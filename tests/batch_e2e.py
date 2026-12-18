"""Real offline editor → roster → DOCX archives → changed-only reissue → reconciliation."""
import hashlib
import io
import json
import os
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

URL = (Path(__file__).resolve().parents[1] / "app" / "index.html").as_uri()
DATA = '单号,团队,人数\nA01,"北区,一组",012\nB02,南区二组,025\nC03,西区三组,001'


class Mail(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        api = sync_playwright().start()
        self.addCleanup(api.stop)
        browser = api.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
        self.addCleanup(browser.close)
        self.p = p = browser.new_page(accept_downloads=True)
        p.set_default_timeout(8000)
        self.errors = []
        p.on('pageerror', lambda e: self.errors.append(str(e)))
        p.on('request', lambda r: self.errors.append(r.url) if r.url.startswith('http') else None)
        p.goto(URL)
        p.click('[data-id="tongzhi"]')
        p.fill("#f_title", "关于【团队】参训的通知")
        p.fill("#f_to", "【团队】")
        p.fill("#bodyText", "请安排【人数】人现场培训。\n特此通知。")
        p.click("#toStep3Btn")
        p.get_by_label("附件说明", exact=True).fill('【团队】名单')
        p.click("#batchOpen")

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def download(self, name):
        p = self.p
        expect(p.locator('#batchFiles')).to_be_disabled()
        p.check('#batchApprove')
        with p.expect_download() as event:
            p.click('#batchFiles')
        target = self.folder / name
        event.value.save_as(target)
        return target

    def test_merge_and_reissue(self):
        p = self.p
        p.fill('#batchData', DATA)
        p.click('#batchCheck')
        expect(p.locator('#batchCounts')).to_contain_text("新增 3")
        p.click('#batchNext')
        expect(p.locator('#batchInfo')).to_contain_text("南区二组名单")
        original = self.download("all.zip")
        with ZipFile(original) as z:
            self.assertIsNone(z.testzip())
            self.assertEqual(len(z.namelist()), 4)
            manifest = z.read('manifest.json')
            record = json.loads(manifest)['records'][0]
            self.assertNotIn("北区", manifest.decode())
            one = z.read("doc-A01.docx")
            self.assertEqual(record['sha256'], hashlib.sha256(one).hexdigest())
            with ZipFile(io.BytesIO(one)) as doc:
                xml = ET.fromstring(doc.read("word/document.xml"))
                content = ''.join(xml.itertext())
                for text in ["关于北区,一组参训的通知", "北区,一组：", "附件：北区,一组名单", "012人"]:
                    self.assertIn(text, content)
                for text in ["南区", "西区", "【"]:
                    self.assertNotIn(text, content)
        expect(p.locator('#batchReceipt')).to_have_value(hashlib.sha256(manifest).hexdigest())
        p.set_input_files('#batchPast', {"name":"manifest.json","mimeType":"application/json","buffer":manifest})
        p.fill('#batchPastHash', '0' * 64)
        p.click('#batchCheck')
        expect(p.locator('#batchStatus')).to_contain_text('与独立留存值不一致')
        p.fill('#batchPastHash', hashlib.sha256(manifest).hexdigest())
        p.fill('#batchData', DATA.replace("025","029").replace("C03,西区三组,001", "D04,东区四组,012"))
        p.click('#batchCheck')
        expect(p.locator('#batchCounts')).to_contain_text('新增 1')
        expect(p.locator('#batchCounts')).to_contain_text('变动 1')
        expect(p.locator('#batchCounts')).to_contain_text('待核沿用 1')
        expect(p.locator('#batchNotice')).to_contain_text('C03')
        p.check('#batchApprove')
        p.click('#batchFiles')
        expect(p.locator('#batchStatus')).to_contain_text('实际 Word')
        carried = {'name':'doc-A01.docx','mimeType':'application/octet-stream','buffer':one}
        p.set_input_files('#batchCarry', {**carried, 'buffer': b'wrong'})
        p.check('#batchApprove')
        p.click('#batchFiles')
        expect(p.locator('#batchStatus')).to_contain_text('内容不符')
        p.set_input_files('#batchCarry', carried)
        delta = self.download("delta.zip")
        with ZipFile(delta) as z:
            expect(p.locator('#batchReceipt')).to_have_value(hashlib.sha256(z.read('manifest.json')).hexdigest())
            self.assertEqual(json.loads(z.read('manifest.json'))['parent'], hashlib.sha256(manifest).hexdigest())
            self.assertEqual(sorted(z.namelist()), ['doc-B02.docx','doc-D04.docx','manifest.json'])
            files = [{'name':n,'mimeType':'application/octet-stream','buffer':z.read(n)} for n in z.namelist()]
        p.click('#batchVerify summary')
        p.set_input_files('#batchManifest', files[-1])
        p.set_input_files('#batchDocs', files[:2])
        p.click('#batchRunVerify')
        expect(p.locator('#batchVerified')).to_contain_text('缺少 1：doc-A01.docx')
        p.set_input_files('#batchDocs', files[:2]+[{'name':'doc-A01.docx','mimeType':'application/octet-stream','buffer':one}])
        p.click('#batchRunVerify')
        expect(p.locator('#batchVerified')).to_contain_text('一致 3 / 3')
        p.click('#batchClose')
        p.click('#batchOpen')
        expect(p.locator('#batchData')).to_have_value('')
        self.assertNotIn('北区', p.evaluate('JSON.stringify(localStorage)'))

    def test_invalid_mime_is_text_and_review_resets(self):
        p = self.p
        p.set_viewport_size({'width': 375, 'height': 812})
        p.set_input_files('#batchCsv', {'name':'roster.csv','mimeType':'text/html',
                                       'buffer':DATA.replace('南区二组','<b>南区二组</b>').encode()})
        p.wait_for_function("document.querySelector('#batchData').value.includes('南区')")
        p.click('#batchCheck')
        p.click('#batchNext')
        expect(p.locator('#batchInfo b')).to_have_count(0)
        self.assertTrue(p.locator('#batchDialog').evaluate('e=>e.scrollWidth<=e.clientWidth'))
        p.check('#batchApprove')
        p.fill('#batchData', DATA.replace('A01','B02'))
        expect(p.locator('#batchFiles')).to_be_disabled()
        p.click('#batchCheck')
        expect(p.locator('#batchStatus')).to_contain_text('重复单号')
        expect(p.locator('#batchReview')).to_be_hidden()

if __name__ == '__main__':
    unittest.main()
