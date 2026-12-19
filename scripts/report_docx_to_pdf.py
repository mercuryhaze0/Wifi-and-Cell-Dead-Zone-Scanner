from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.table import Table as DocxTable
from docx.text.paragraph import Paragraph
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    KeepTogether,
    LongTable,
    Image,
    PageBreak,
    Paragraph as PdfParagraph,
    Spacer,
    TableStyle,
)
from reportlab.platypus.doctemplate import BaseDocTemplate, Frame, PageTemplate


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "output" / "Dual_Network_Dead_Zone_Mapping_Live_Project_Report.docx"
TARGET = ROOT / "output" / "Dual_Network_Dead_Zone_Mapping_Live_Project_Report.pdf"
LOGO = ROOT / "output" / "srm_logo.png"


def escaped(value):
    return (value or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def has_page_break(paragraph):
    return bool(paragraph._p.xpath('.//w:br[@w:type="page"]'))


def iter_block_items(parent):
    parent_elm = parent.element.body
    for child in parent_elm.iterchildren():
        if child.tag.endswith("}p"):
            yield Paragraph(child, parent)
        elif child.tag.endswith("}tbl"):
            yield DocxTable(child, parent)


class ReportDocTemplate(BaseDocTemplate):
    def __init__(self, filename):
        # Same geometry as the supplied IDS report: 1.25in left and 1in on
        # the other margins. The content style below mirrors its Times New
        # Roman 12pt, 1.5-spaced academic body.
        super().__init__(filename, pagesize=A4, rightMargin=2.54 * cm, leftMargin=3.175 * cm, topMargin=2.54 * cm, bottomMargin=2.54 * cm)
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="body")
        self.addPageTemplates([PageTemplate(id="report", frames=frame, onPage=self.footer)])

    def footer(self, canvas, doc):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#BFBFBF"))
        canvas.setLineWidth(0.35)
        canvas.line(doc.leftMargin, 1.55 * cm, A4[0] - doc.rightMargin, 1.55 * cm)
        canvas.setFont("Times-Roman", 8.5)
        canvas.setFillColor(colors.black)
        canvas.drawCentredString(A4[0] / 2, 1.15 * cm, f"Dual-Network Dead Zone Mapping System | Page {doc.page}")
        canvas.restoreState()


def styles():
    base = getSampleStyleSheet()
    return {
        "body": ParagraphStyle("body", parent=base["BodyText"], fontName="Times-Roman", fontSize=12, leading=18, alignment=TA_JUSTIFY, spaceAfter=7),
        "title": ParagraphStyle("title", parent=base["Title"], fontName="Times-Bold", fontSize=18, leading=23, alignment=TA_CENTER, spaceAfter=12, textColor=colors.black),
        "cover": ParagraphStyle("cover", parent=base["BodyText"], fontName="Times-Roman", fontSize=12, leading=17, alignment=TA_CENTER, spaceAfter=6),
        "cover_bold": ParagraphStyle("coverbold", parent=base["BodyText"], fontName="Times-Bold", fontSize=13, leading=18, alignment=TA_CENTER, spaceAfter=6),
        "chapter": ParagraphStyle("chapter", parent=base["Heading1"], fontName="Times-Bold", fontSize=14, leading=21, alignment=TA_CENTER, spaceBefore=0, spaceAfter=12, keepWithNext=True),
        "heading": ParagraphStyle("heading", parent=base["Heading2"], fontName="Times-Bold", fontSize=12, leading=18, alignment=TA_LEFT, spaceBefore=12, spaceAfter=6, keepWithNext=True),
        "center": ParagraphStyle("center", parent=base["BodyText"], fontName="Times-Bold", fontSize=15, leading=19, alignment=TA_CENTER, spaceBefore=12, spaceAfter=10),
        "toc": ParagraphStyle("toc", parent=base["BodyText"], fontName="Times-Roman", fontSize=10.5, leading=14, alignment=TA_LEFT, spaceAfter=2),
        "bullet": ParagraphStyle("bullet", parent=base["BodyText"], fontName="Times-Roman", fontSize=12, leading=18, alignment=TA_JUSTIFY, leftIndent=15, firstLineIndent=-9, bulletIndent=4, spaceAfter=4),
        "table": ParagraphStyle("table", parent=base["BodyText"], fontName="Times-Roman", fontSize=8.5, leading=10.5, alignment=TA_LEFT),
        "table_head": ParagraphStyle("tablehead", parent=base["BodyText"], fontName="Times-Bold", fontSize=8.5, leading=10.5, alignment=TA_CENTER, textColor=colors.white),
    }


def paragraph_flowable(paragraph, style_map):
    text = paragraph.text.strip()
    if has_page_break(paragraph):
        return PageBreak()
    if paragraph._p.xpath(".//w:drawing") and LOGO.exists():
        image = Image(str(LOGO), width=2.4 * 72, height=0.76 * 72)
        image.hAlign = "CENTER"
        return image
    if not text:
        return Spacer(1, 4)
    name = paragraph.style.name
    if text in {"BONAFIDE CERTIFICATE", "DECLARATION", "ACKNOWLEDGEMENT", "ABSTRACT", "TABLE OF CONTENTS"}:
        return PdfParagraph(escaped(text), style_map["center"])
    if name == "Heading 1" or text.startswith("CHAPTER ") or text in {"REFERENCES", "APPENDIX A: USER MANUAL", "APPENDIX B: MEASURED WIFI RECORD SCHEMA"}:
        return PdfParagraph(escaped(text), style_map["chapter"])
    if name == "Heading 2" or (text[:1].isdigit() and "." in text[:5]):
        return PdfParagraph(escaped(text), style_map["heading"])
    if name == "List Paragraph":
        return PdfParagraph(escaped(text), style_map["bullet"], bulletText="•")
    if paragraph.alignment == WD_ALIGN_PARAGRAPH.CENTER:
        if text in {"Live Project Report"} or text.startswith("Dual-Network WiFi and Cellular Dead Zone"):
            return PdfParagraph(escaped(text), style_map["title"])
        return PdfParagraph(escaped(text), style_map["cover_bold"] if text.isupper() else style_map["cover"])
    if name == "Normal" and len(text) < 100 and (text.isupper() or text in {"on", "Submitted by", "Under the guidance of"}):
        return PdfParagraph(escaped(text), style_map["cover_bold"] if text.isupper() else style_map["cover"])
    if text.startswith("Chapter ") or (text.startswith(("1.", "2.", "3.", "4.", "5.", "6.", "7.", "Appendix")) and len(text) < 70):
        return PdfParagraph(escaped(text), style_map["toc"])
    return PdfParagraph(escaped(text).replace("\n", "<br/>"), style_map["body"])


def table_flowable(table, style_map, available_width):
    rows = []
    is_cover_members = bool(table.rows) and any("Arjeet Srivastava" in cell.text for cell in table.rows[0].cells)
    for row_index, row in enumerate(table.rows):
        output = []
        for cell in row.cells:
            cell_text = "<br/>".join(escaped(p.text) for p in cell.paragraphs if p.text.strip()) or " "
            if is_cover_members:
                cell_style = style_map["cover_bold"] if row_index == 0 else style_map["cover"]
            else:
                cell_style = style_map["table_head"] if row_index == 0 else style_map["table"]
            output.append(PdfParagraph(cell_text, cell_style))
        rows.append(output)
    columns = len(rows[0]) if rows else 1
    widths = [available_width / columns] * columns
    t = LongTable(rows, colWidths=widths, repeatRows=1, hAlign="LEFT")
    commands = [
        ("GRID", (0, 0), (-1, -1), 0.35 if not is_cover_members else 0, colors.HexColor("#D9D9D9")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    if not is_cover_members:
        commands.extend([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F4E79")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ])
        for row in range(1, len(rows)):
            if row % 2 == 0:
                commands.append(("BACKGROUND", (0, row), (-1, row), colors.HexColor("#EAF2F8")))
    else:
        commands.append(("ALIGN", (0, 0), (-1, -1), "CENTER"))
    t.setStyle(TableStyle(commands))
    return t


def main():
    if not SOURCE.exists():
        raise FileNotFoundError(SOURCE)
    docx = Document(SOURCE)
    style_map = styles()
    story = []
    for item in iter_block_items(docx):
        if isinstance(item, Paragraph):
            story.append(paragraph_flowable(item, style_map))
        else:
            story.append(table_flowable(item, style_map, A4[0] - 3.9 * cm))
            story.append(Spacer(1, 6))
    pdf = ReportDocTemplate(str(TARGET))
    pdf.build(story)
    print(TARGET)


if __name__ == "__main__":
    main()
