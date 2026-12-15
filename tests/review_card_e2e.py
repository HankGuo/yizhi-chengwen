"""Drive the real local page through DOCX export and manual review-card output."""
import hashlib
import os
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = (Path(__file__).resolve().parents[1] / "app" / "index.html").as_uri()


class ReviewCard(unittest.TestCase):
    def test_review_card_tracks_exact_file_and_requires_manual_outcome(self):
        with sync_playwright() as api, tempfile.TemporaryDirectory() as tmp:
            browser = api.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
            page = browser.new_page(accept_downloads=True)
            page.set_default_timeout(7000)
            errors, outgoing = [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("request", lambda request: outgoing.append(request.url)
                    if request.url.startswith(("https://", "http://")) else None)
            page.goto(URL)
            page.click('[data-id="tongzhi"]')
            page.fill("#f_title", "非公开文件名")
            body = "这是一段不能出现在验版卡的正文。"
            page.fill("#bodyText", body)
            page.click("#toStep3Btn")
            work = Path(tmp)

            def download(selector, dest):
                with page.expect_download() as pending:
                    page.click(selector)
                target = work / dest
                pending.value.save_as(target)
                return target

            original = download("#dlBtn", "第一版.docx")
            original_hash = hashlib.sha256(original.read_bytes()).hexdigest()
            page.click("#reviewOpen")
            page.locator("#reviewFile").set_input_files(original)
            expect(page.locator("#reviewFileStatus")).to_contain_text(original_hash)
            page.select_option("#reviewTarget", "Microsoft Word")
            page.fill("#reviewVersion", "Word 16 / Windows")
            page.select_option("#reviewOutcome", "pass")
            expect(page.locator("#reviewDownload")).to_be_disabled()
            for check in page.locator("#reviewForm input[type=checkbox]").all():
                check.check()
            record = download("#reviewDownload", "review1.txt").read_text(encoding="utf-8-sig")
            self.assertIn(original_hash, record)
            self.assertIn("Word 16 / Windows", record)
            self.assertIn("版式可交付", record)
            self.assertEqual(record.count("[x]"), 4)
            for text in ("第一版", "非公开文件名", body):
                self.assertNotIn(text, record)

            page.select_option("#reviewTarget", "WPS Writer")
            expect(page.locator("#reviewOutcome")).to_have_value("")
            expect(page.locator("#reviewDownload")).to_be_disabled()
            page.get_by_role("button", name="关闭验版卡").click()
            page.click("#btnBack2")
            page.fill("#bodyText", body + "已修改。")
            page.click("#toStep3Btn")
            updated = download("#dlBtn", "第二版.docx")
            updated_hash = hashlib.sha256(updated.read_bytes()).hexdigest()
            self.assertNotEqual(original_hash, updated_hash)
            page.click("#reviewOpen")
            expect(page.locator("#reviewDownload")).to_be_disabled()
            page.locator("#reviewFile").set_input_files(updated)
            expect(page.locator("#reviewFileStatus")).to_contain_text(updated_hash)
            page.select_option("#reviewTarget", "WPS Writer")
            page.fill("#reviewVersion", "WPS 12 / Linux")
            page.select_option("#reviewOutcome", "revise")
            record = download("#reviewDownload", "review2.txt").read_text(encoding="utf-8-sig")
            self.assertIn(updated_hash, record)
            self.assertNotIn(original_hash, record)
            self.assertIn("待修订或复核", record)
            self.assertEqual(record.count("[ ]"), 4)

            invalid = work / "bad.docx"
            invalid.write_text("not-a-zip")
            page.locator("#reviewFile").set_input_files(invalid)
            expect(page.locator("#reviewFileStatus")).to_contain_text("ZIP")
            expect(page.locator("#reviewDownload")).to_be_disabled()
            self.assertEqual(errors, [])
            self.assertEqual(outgoing, [])
            browser.close()


if __name__ == "__main__":
    unittest.main()
