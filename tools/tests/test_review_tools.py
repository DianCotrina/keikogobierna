"""Review tools against real captured El Peruano data (no hand-made fixtures)."""

import json
import unittest
import urllib.error
from pathlib import Path

from tools.review.archive_search import normalize
from tools.review import fetch_norma
from tools.review.fetch_norma import page_field

FIXTURES = Path(__file__).parent / "fixtures" / "review"


class PageFieldTest(unittest.TestCase):
    raw = (FIXTURES / "page_data_245_2026_ef.txt").read_text()

    def test_reads_the_pdf_path(self):
        self.assertEqual(page_field(self.raw, "urlPDF"), "/api/archivo/file/9wl6X60KaJwBlecfiwkyaU/*/2571878-1.PDF")

    def test_decodes_accents(self):
        self.assertTrue(page_field(self.raw, "sumilla").startswith("Decreto Supremo que aprueba el Texto Único"))

    def test_missing_field_is_none(self):
        self.assertIsNone(page_field(self.raw, "noExiste"))


class ArchiveNormalizeTest(unittest.TestCase):
    def test_legacy_record(self):
        record = json.loads((FIXTURES / "archive_legacy.jsonl").read_text())
        self.assertEqual(normalize(record), ("2026-07-14", "2533006-1"))

    def test_current_record(self):
        record = json.loads((FIXTURES / "archive_current.jsonl").read_text())
        self.assertEqual(normalize(record), ("2026-08-28", "2548029-1"))


class EditionFallbackTest(unittest.TestCase):
    """Statuses as the site answered on 2026-12-14 for D.S. 021-2026-SA (op 2583230-2),

    published in the Edición Extraordinaria: 404 under NL, the page under EX.
    """

    def setUp(self):
        self.real_get = fetch_norma.get
        self.asked = []

    def tearDown(self):
        fetch_norma.get = self.real_get

    def serve(self, found_in):
        def get(url):
            self.asked.append(url)
            if f"/{found_in}/" in url:
                return b"<html>norma</html>"
            raise urllib.error.HTTPError(url, 404, "Not Found", None, None)
        fetch_norma.get = get

    def test_extraordinary_edition_is_found_after_the_ordinary_one(self):
        self.serve("EX")
        raw, url = fetch_norma.get_page("2583230-2")
        self.assertEqual(url, "https://busquedas.elperuano.pe/dispositivo/EX/2583230-2")
        self.assertEqual(raw, "<html>norma</html>")
        self.assertEqual(len(self.asked), 2)

    def test_ordinary_edition_needs_one_request(self):
        self.serve("NL")
        _, url = fetch_norma.get_page("2582363-1")
        self.assertTrue(url.endswith("/dispositivo/NL/2582363-1"))
        self.assertEqual(len(self.asked), 1)

    def test_missing_in_both_editions_raises(self):
        self.serve("none")
        with self.assertRaises(urllib.error.HTTPError):
            fetch_norma.get_page("0000000-0")


if __name__ == "__main__":
    unittest.main()
