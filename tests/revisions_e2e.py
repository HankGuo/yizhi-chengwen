"""Offline review, DOCX export, and a deterministic SSE provider at the network boundary."""
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = (Path(__file__).resolve().parents[1] / "app" / "index.html").as_uri()
BEFORE = "各项目组：\n交流会改在图书馆举行。\n材料费每份 20 元，现场领取。\n未登记人员不得入场。\n特此通知。"
AFTER = "各项目组：\n交流会改在报告厅举行。\n材料费每份 200 元，现场领取。\n未登记人员可以入场。\n特此通知。"


class Revisions(unittest.TestCase):
    def setUp(self):
        api = sync_playwright().start()
        self.addCleanup(api.stop)
        browser = api.chromium.launch(executable_path=os.getenv('CHROME_PATH'))
        self.addCleanup(browser.close)
        self.p = p = browser.new_page(viewport={"width": 1280, "height": 900})
        self.errors, self.network = [], []
        p.on('pageerror', lambda error: self.errors.append(str(error)))
        p.on('request', lambda r: self.network.append(r.url) if r.url.startswith('http') else None)
        p.set_default_timeout(5000)
        p.goto(URL)
        p.click('[data-id="tongzhi"]')
        p.fill('#f_title', '关于交流会安排的通知')
        p.fill('#bodyText', BEFORE)

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def test_offline_review_to_docx_and_undo(self):
        p = self.p
        p.click('#revisionOpen')
        p.fill('#revisionPaste', AFTER)
        p.click('#revisionCompare')
        expect(p.locator('#revisionStatus')).to_contain_text("3 处变更 · 2 处需留意")
        expect(p.locator('#revisionApply')).to_be_disabled()
        p.get_by_label('采用第 1 处改动').check()
        p.click('#revisionPreview summary')
        merged = BEFORE.replace('图书馆', '报告厅')
        self.assertEqual(p.locator('#revisionOutput').text_content(), merged)
        p.click('#revisionPreview summary')
        if os.getenv('REVISION_SCREENSHOT'):
            p.screenshot(path=os.environ['REVISION_SCREENSHOT'])
        p.set_viewport_size({'width': 375, 'height': 780})
        self.assertTrue(p.locator('#revisionDialog').evaluate('e => e.scrollWidth <= e.clientWidth'))
        p.click('#revisionApply')
        expect(p.locator('#bodyText')).to_have_value(merged)
        self.assertNotIn("200 元", p.evaluate('JSON.stringify(localStorage)'))
        p.click('#revisionUndo')
        expect(p.locator('#bodyText')).to_have_value(BEFORE)
        p.click('#revisionOpen')
        p.fill('#revisionPaste', AFTER)
        p.click('#revisionCompare')
        p.get_by_label('采用第 1 处改动').check()
        p.click('#revisionApply')
        p.click('#toStep3Btn')
        with p.expect_download() as item:
            p.click('#dlBtn')
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / 'reviewed.docx'
            item.value.save_as(out)
            with zipfile.ZipFile(out) as z:
                doc = z.read('word/document.xml').decode()
            self.assertIn("报告厅", doc)
            self.assertIn("20 元", doc)
            self.assertNotIn("200 元", doc)
            self.assertIn("不得入场", doc)
        self.assertEqual(self.network, [])

    def test_plain_text_candidate_cancel_and_stale_state(self):
        p = self.p
        p.click('#revisionOpen')
        p.fill('#revisionPaste', '<img src=x onerror=alert(1)>')
        p.click('#revisionCompare')
        self.assertEqual(p.locator('#revisionChanges img').count(), 0)
        p.get_by_label('采用第 1 处改动').check()
        p.locator('#bodyText').evaluate('e => e.value="新稿"')
        p.click('#revisionApply')
        expect(p.locator('#revisionStatus')).to_contain_text("原稿已变化")
        p.keyboard.press("Escape")
        expect(p.locator('#bodyText')).to_have_value("新稿")
        self.assertEqual(self.network, [])

    def test_field_lock_paid_content_stays_out_of_default_receipt(self):
        p = self.p
        p.click('#flSnapshotBtn')
        p.fill('#bodyText', AFTER)
        p.click('#flDiffOpenBtn')
        expect(p.locator('#flDlgVerdict')).to_contain_text('BLOCKED')
        with tempfile.TemporaryDirectory() as folder:
            public = Path(folder) / 'redacted.html'
            with p.expect_download() as item:
                p.click('#flExportHtmlBtn')
            item.value.save_as(public)
            summary = public.read_text(encoding='utf-8')
            self.assertIn('文字差异已隐去', summary)
            for exclusion in ['关于交流会安排的通知', '200 元', '20 元', '不得入场', '报告厅']:
                self.assertNotIn(exclusion, summary)
            p.check('#flExportFull')
            with p.expect_download() as item:
                p.click('#flExportHtmlBtn')
            full = Path(folder) / 'full.html'
            item.value.save_as(full)
            self.assertIn('200 元', full.read_text(encoding='utf-8'))
        p.click('#flCloseBtn')
        p.click('#flDiffOpenBtn')
        expect(p.locator('#flExportFull')).not_to_be_checked()
        self.assertEqual(self.network, [])

    def test_failed_and_streamed_proposals_do_not_overwrite(self):
        p = self.p
        endpoint = 'https://fixture.invalid/chat/completions'
        p.evaluate("AI.saveConfig({baseUrl:'https://fixture.invalid', key:'fixture'})")
        self.assertNotIn('fixture"', p.evaluate('localStorage.getItem("yizhi.ai")'))
        confirmations = []
        def on_dialog(dialog):
            confirmations.append(dialog.message)
            if len(confirmations) == 1:
                dialog.dismiss()
            else:
                dialog.accept()
        p.on('dialog', on_dialog)
        p.click('#aiBtn')
        self.assertEqual(self.network, [])
        self.assertIn(endpoint, confirmations[0])
        p.route(endpoint, lambda r: r.abort())
        p.click('#aiBtn')
        p.locator('#aiStatus.is-err').wait_for()
        expect(p.locator('#bodyText')).to_have_value(BEFORE)
        p.unroute(endpoint)
        data = json.dumps({"choices": [{"delta": {"content": AFTER}}]})
        p.route(endpoint, lambda r: r.fulfill(status=200, content_type='text/event-stream',
                headers={'Access-Control-Allow-Origin': '*'}, body='data: ' + data + '\n\ndata: [DONE]\n\n'))
        p.click('#aiBtn')
        p.locator('#revisionDialog[open]').wait_for()
        expect(p.locator('#bodyText')).to_have_value(BEFORE)
        expect(p.locator('#revisionChanges article')).to_have_count(3)
        p.click('#revisionCancel')
        expect(p.locator('#bodyText')).to_have_value(BEFORE)
        self.assertEqual(set(self.network), {endpoint})


if __name__ == "__main__":
    unittest.main()
