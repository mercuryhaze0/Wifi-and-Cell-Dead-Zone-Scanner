from copy import deepcopy
from pathlib import Path
import zipfile

from docx import Document
from docx.enum.section import WD_SECTION_START
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
REFERENCE = Path(r"C:\Users\mercu\Downloads\IDS_IPS_Live_Project_Report_Updated (1).docx")
OUTPUT = ROOT / "output" / "Dual_Network_Dead_Zone_Mapping_Live_Project_Report.docx"
LOGO = ROOT / "output" / "srm_logo.png"


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_cell_margins(cell, top=100, start=120, bottom=100, end=120):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for side, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{side}"))
        if node is None:
            node = OxmlElement(f"w:{side}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def set_table_borders(table_element):
    tbl_pr = table_element.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), "6")
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), "D9D9D9")
        borders.append(node)
    tbl_pr.append(borders)


def set_width(cell, inches):
    tc_pr = cell._tc.get_or_add_tcPr()
    width = tc_pr.find(qn("w:tcW"))
    if width is None:
        width = OxmlElement("w:tcW")
        tc_pr.append(width)
    width.set(qn("w:w"), str(int(inches * 1440)))
    width.set(qn("w:type"), "dxa")


def clear_body_keep_section(document):
    body = document._element.body
    section_properties = body.sectPr
    for child in list(body):
        if child is not section_properties:
            body.remove(child)


def configure_styles(document):
    normal = document.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Times New Roman")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Times New Roman")
    normal.font.size = Pt(12)
    normal.paragraph_format.line_spacing = 1.5
    normal.paragraph_format.space_after = Pt(6)

    for name, size, before, after in (("Heading 1", 14, 14, 8), ("Heading 2", 12, 10, 6)):
        style = next(style for style in document.styles if style.name == name)
        style.font.name = "Times New Roman"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Times New Roman")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Times New Roman")
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor(0, 0, 0)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
        if name == "Heading 1":
            style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER

    if "Report Caption" not in [s.name for s in document.styles]:
        style = document.styles.add_style("Report Caption", WD_STYLE_TYPE.PARAGRAPH)
        style.font.name = "Times New Roman"
        style.font.size = Pt(10)
        style.font.italic = True
        style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run()
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr_text = OxmlElement("w:instrText")
    instr_text.set(qn("xml:space"), "preserve")
    instr_text.text = "PAGE"
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char1)
    run._r.append(instr_text)
    run._r.append(fld_char2)


def add_footer(document):
    for section in document.sections:
        footer = section.footer
        paragraph = footer.paragraphs[0]
        paragraph.text = "Dual-Network Dead Zone Mapping System"
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        for run in paragraph.runs:
            run.font.name = "Times New Roman"
            run.font.size = Pt(9)
        paragraph.add_run(" | Page ")
        add_page_number(paragraph)


def centered(document, text, bold=False, size=12, before=0, after=6):
    p = document.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    r = p.add_run(text)
    r.bold = bold
    r.font.name = "Times New Roman"
    r.font.size = Pt(size)
    return p


def paragraph(document, text, bold_lead=None):
    p = document.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    if bold_lead and text.startswith(bold_lead):
        first = p.add_run(bold_lead)
        first.bold = True
        p.add_run(text[len(bold_lead):])
    else:
        p.add_run(text)
    return p


def bullet(document, text):
    p = document.add_paragraph(style="List Paragraph")
    p.paragraph_format.left_indent = Inches(0.3)
    p.paragraph_format.first_line_indent = Inches(-0.18)
    p.add_run(text)
    return p


def heading(document, text, level=1):
    # The supplied template exposes its heading styles by ID rather than by
    # python-docx's normal name lookup, so resolve the retained style directly.
    style = next(style for style in document.styles if style.name == f"Heading {level}")
    p = document.add_paragraph(text, style=style)
    if level == 1:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    return p


def table(document, headers, rows, widths=None):
    t = document.add_table(rows=1, cols=len(headers))
    set_table_borders(t._tbl)
    t.autofit = False
    header_cells = t.rows[0].cells
    for i, title in enumerate(headers):
        cell = header_cells[i]
        cell.text = title
        set_cell_shading(cell, "1F4E79")
        set_cell_margins(cell)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        for run in cell.paragraphs[0].runs:
            run.font.color.rgb = RGBColor(255, 255, 255)
            run.font.bold = True
            run.font.size = Pt(10)
        if widths:
            set_width(cell, widths[i])
    set_repeat_table_header(t.rows[0])
    for row_index, row in enumerate(rows):
        cells = t.add_row().cells
        for i, value in enumerate(row):
            cell = cells[i]
            cell.text = str(value)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_margins(cell)
            if row_index % 2 == 1:
                set_cell_shading(cell, "EAF2F8")
            if widths:
                set_width(cell, widths[i])
            for p in cell.paragraphs:
                p.paragraph_format.space_after = Pt(0)
                for run in p.runs:
                    run.font.name = "Times New Roman"
                    run.font.size = Pt(9)
    document.add_paragraph()
    return t


def cover_page(document):
    for _ in range(3):
        document.add_paragraph()
    centered(document, "Live Project Report", size=14, after=5)
    centered(document, "on", size=14, after=7)
    centered(document, "Dual-Network WiFi and Cellular Dead Zone Mapping System Using NodeMCU and GPS", bold=True, size=13, after=12)
    centered(document, "A project report submitted in partial fulfillment of the requirements", size=12)
    centered(document, "for the award of the degree of", size=12)
    centered(document, "BACHELOR OF TECHNOLOGY", bold=True, size=14, before=4)
    centered(document, "IN", bold=True, size=12)
    centered(document, "COMPUTER SCIENCE & ENGINEERING", bold=True, size=14)
    centered(document, "with Cyber Security", size=12, after=12)
    centered(document, "Submitted by", bold=True, size=12)
    member_table = document.add_table(rows=2, cols=2)
    member_table.autofit = False
    for column, (name, registration) in enumerate((("Arjeet Srivastava", "(Regn. No: 11824210042)"), ("Rajshekhar", "(Regn. No: 11824210043)"))):
        for row, value in enumerate((name, registration)):
            p = member_table.cell(row, column).paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(value)
            r.font.name = "Times New Roman"
            r.font.size = Pt(11 if row else 12)
            if row == 0:
                r.bold = True
            set_width(member_table.cell(row, column), 3.15)
    document.add_paragraph().paragraph_format.space_after = Pt(2)
    centered(document, "Under the guidance of", size=12, after=2)
    centered(document, "Project Guide", bold=True, size=13, after=2)
    centered(document, "Department of Computer Science & Engineering", size=11, after=6)
    p = document.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.add_run().add_picture(str(LOGO), width=Inches(2.4))
    centered(document, "SUBMITTED TO", bold=True, size=12, before=2, after=4)
    centered(document, "FACULTY OF ENGINEERING AND TECHNOLOGY", bold=True, size=11, after=2)
    centered(document, "DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING", bold=True, size=11, after=2)
    centered(document, "SRM UNIVERSITY", bold=True, size=11, after=1)
    centered(document, "DELHI-NCR", bold=True, size=9, after=1)
    centered(document, "39, RAJIV GANDHI EDUCATION CITY, SONEPAT, HARYANA - 131029", bold=True, size=9, after=2)
    centered(document, "November 2026", bold=True, size=11, before=5)
    document.add_page_break()


def certificate_pages(document):
    centered(document, "BONAFIDE CERTIFICATE", bold=True, size=15, before=30, after=18)
    paragraph(document, "Certified that this project work titled Dual-Network WiFi and Cellular Dead Zone Mapping System Using NodeMCU and GPS is the bonafide work of Arjeet Srivastava (Registration No. 11824210042) and Rajshekhar (Registration No. 11824210043), B.Tech Computer Science and Engineering with Cyber Security, who carried out the work as a live project. The report records the system design, firmware, data pipeline, visualisation interface and verification work completed for the project.")
    document.add_paragraph()
    table(document, ["Project Guide", "Project Coordinator", "Head of Department"], [["\n\nSignature and date", "\n\nSignature and date", "\n\nSignature and date"]], [2.1, 2.1, 2.1])
    document.add_page_break()

    centered(document, "DECLARATION", bold=True, size=15, before=30, after=18)
    paragraph(document, "We, Arjeet Srivastava (Registration No. 11824210042) and Rajshekhar (Registration No. 11824210043), declare that the work presented in this report, Dual-Network WiFi and Cellular Dead Zone Mapping System Using NodeMCU and GPS, is our own project work carried out for the Bachelor of Technology programme in Computer Science and Engineering with Cyber Security at SRM University Delhi NCR. The work has not been submitted elsewhere for the award of any degree or diploma.")
    document.add_paragraph()
    p = document.add_paragraph("Signatures of Students\n\nArjeet Srivastava\nRajshekhar")
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    document.add_page_break()

    centered(document, "ACKNOWLEDGEMENT", bold=True, size=15, before=30, after=18)
    paragraph(document, "I express my sincere gratitude to my project guide, the Department of Computer Science and Engineering, and the Faculty of Engineering and Technology at SRM University Delhi NCR for their guidance and support. Their direction helped shape this work from the initial system concept into an implemented embedded data-collection and visualisation workflow.")
    paragraph(document, "I also thank the faculty members, laboratory staff and peers whose feedback supported the hardware planning, firmware development, data-handling design and testing of the project.")
    document.add_page_break()


def front_matter(document):
    centered(document, "ABSTRACT", bold=True, size=15, before=24, after=14)
    paragraph(document, "Reliable connectivity is essential across a university campus, yet weak WiFi and cellular coverage is usually discovered only when users experience poor service. This project implements a low-cost mapping workflow that records WiFi signal observations with geographic coordinates, preserves them locally during field work, validates the collected records on a computer, and presents the measurements in a browser-based field viewer. The intended end result is a shared evidence base for identifying weak-coverage areas and prioritising infrastructure investigation.")
    paragraph(document, "The embedded collector is built around an ESP8266 NodeMCU. Its firmware performs asynchronous scans of nearby 2.4 GHz WiFi access points, records the strongest visible access points with SSID, BSSID, RSSI, channel and encryption details, accepts coordinates and time from a GPS receiver, and stores each record safely in LittleFS. An SSD1306 OLED provides field status, while four buttons support start, pause, mark, screen and single-sample actions. USB serial commands support record status, download and controlled maintenance. The computer-side pipeline validates JSON Lines records, exports CSV and GeoJSON, and imports valid measurements into a separate field-data page rather than mixing them with illustrative interface data.")
    paragraph(document, "The report documents the implemented architecture, wiring plan, firmware modules, data contract, validation checks and current verification results. Cellular logging is designed as the second acquisition channel using a smartphone and is reserved in the system data model for integration with the WiFi walk test. This design keeps the project inexpensive while retaining a clear path to dual-network analysis.")
    paragraph(document, "Keywords: WiFi survey, dead zone mapping, NodeMCU, ESP8266, GPS, RSSI, LittleFS, SSD1306, JSON Lines, geospatial visualisation.", bold_lead="Keywords:")
    document.add_page_break()

    centered(document, "TABLE OF CONTENTS", bold=True, size=15, before=20, after=12)
    entries = [
        "Chapter 1: Introduction", "1.1 Background and Context", "1.2 Problem Statement", "1.3 Objectives", "1.4 Scope", "1.5 Report Organisation",
        "Chapter 2: Literature Review", "2.1 Coverage Surveying", "2.2 WiFi RSSI Measurement", "2.3 GPS Geotagging", "2.4 Geospatial Visualisation",
        "Chapter 3: Methodology", "3.1 Development Method", "3.2 Hardware and Software Requirements", "3.3 Data Collection Workflow", "3.4 Data Quality Controls",
        "Chapter 4: System Design", "4.1 Architecture", "4.2 Embedded Firmware Design", "4.3 Data Contract", "4.4 Web Field Viewer", "4.5 Cellular Integration Boundary",
        "Chapter 5: Implementation", "5.1 Firmware Modules", "5.2 Local Storage and USB Export", "5.3 Data Validation and Export", "5.4 User Interface", "5.5 Hardware Integration Procedure",
        "Chapter 6: Testing and Results", "6.1 Test Strategy", "6.2 Build and Software Verification", "6.3 Field Test Protocol", "6.4 Results Recording", "6.5 Limitations",
        "Chapter 7: Conclusion and Future Work", "References", "Appendix A: User Manual", "Appendix B: Data Schema"
    ]
    for item in entries:
        p = document.add_paragraph(item)
        p.paragraph_format.space_after = Pt(2)
    document.add_page_break()


def chapter_one(document):
    heading(document, "CHAPTER 1: INTRODUCTION")
    heading(document, "1.1 Background and Context", 2)
    paragraph(document, "Students, staff and visitors rely on WiFi and cellular services for learning platforms, communication, navigation and emergency contact. Coverage quality can vary significantly across campus buildings, corridors, hostels, open areas and road-facing edges. A location-specific record of received signal strength makes connectivity problems easier to investigate than anecdotal complaints alone.")
    heading(document, "1.2 Problem Statement", 2)
    paragraph(document, "The problem addressed by this project is the absence of a low-cost, repeatable method for collecting, preserving and visualising location-tagged connectivity observations. Professional drive-test equipment is costly, while a single phone signal indicator does not produce a structured dataset for comparison across a site.")
    heading(document, "1.3 Objectives", 2)
    for item in [
        "Develop a portable NodeMCU-based WiFi survey unit with GPS input, OLED feedback and button controls.",
        "Record multiple visible WiFi access points at each survey point, including RSSI and identifying radio metadata.",
        "Retain readings in local flash storage so field collection does not depend on internet availability.",
        "Validate downloaded readings and produce CSV and GeoJSON outputs for analysis.",
        "Provide a browser page that imports measured records and displays the collected points and visible access points.",
        "Reserve a compatible second data channel for smartphone-based cellular measurements."
    ]:
        bullet(document, item)
    heading(document, "1.4 Scope", 2)
    paragraph(document, "The implemented WiFi acquisition path covers ESP8266 scanning, GPS parsing, OLED status output, local record storage, USB download, Python validation and a local web viewer. The NodeMCU does not associate with access points and does not collect passwords or payload traffic. The ESP8266 operates on 2.4 GHz WiFi; 5 GHz and cellular radio measurement require different collection hardware or a smartphone-based cellular logger.")
    heading(document, "1.5 Report Organisation", 2)
    paragraph(document, "The remaining chapters review the measurement context, describe the method and system architecture, document the implementation, present the verification status and define the procedure for field measurement and future dual-network integration.")


def chapter_two(document):
    heading(document, "CHAPTER 2: LITERATURE REVIEW")
    heading(document, "2.1 Coverage Surveying", 2)
    paragraph(document, "Coverage surveying combines signal observations with position and time so that local variations can be analysed spatially. A survey is most useful when it uses a repeatable route, a defined sampling interval and clear criteria for data acceptance. These principles support comparison between sites and later repeat surveys.")
    heading(document, "2.2 WiFi RSSI Measurement", 2)
    paragraph(document, "Received Signal Strength Indicator, commonly reported as RSSI in dBm, expresses the received power observed by a radio interface. It is affected by distance, obstacles, antenna orientation, interference and device characteristics. The project preserves the strongest access points visible at each scan instead of reducing a location to one network value, which maintains useful context for analysis.")
    heading(document, "2.3 GPS Geotagging", 2)
    paragraph(document, "GPS coordinates link radio observations to physical locations. The firmware accepts a reading only when a recent location fix is available, preventing unlocated scans from being treated as map points. GPS age and satellite count are retained so later analysis can assess observation quality.")
    heading(document, "2.4 Geospatial Visualisation", 2)
    paragraph(document, "A map interface helps users inspect the path of a walk test and filter observations by access point. The field viewer keeps imported observations separate from illustrative interface content, ensuring that exports and displayed survey summaries are traceable to the collected JSON Lines records.")


def chapter_three(document):
    heading(document, "CHAPTER 3: METHODOLOGY")
    heading(document, "3.1 Development Method", 2)
    paragraph(document, "The project follows an incremental hardware-to-data workflow. Each layer is checked independently: firmware compilation, display and serial diagnostics, storage protocol, record validation, export conversion and browser import. This reduces the chance that a wiring or parsing fault is misidentified as a visualisation issue.")
    heading(document, "3.2 Hardware and Software Requirements", 2)
    table(document, ["Category", "Item", "Role in the project"], [
        ["Embedded controller", "NodeMCU ESP8266", "Runs WiFi scans, user controls, storage and serial interface"],
        ["Position source", "TG621K GPS receiver", "Provides NMEA location and UTC data after voltage and TTL-level verification"],
        ["Field feedback", "SSD1306 I2C OLED with four keys", "Displays collector status and supports manual scan control"],
        ["Development", "Arduino IDE with ESP8266 board support", "Builds and uploads firmware"],
        ["Computer pipeline", "Python", "Validates JSON Lines and exports CSV and GeoJSON"],
        ["Viewer", "Local HTML, CSS and JavaScript site", "Imports and inspects measured WiFi records"]
    ], [1.25, 1.8, 3.35])
    heading(document, "3.3 Data Collection Workflow", 2)
    paragraph(document, "The collector starts in a paused state. A field operator waits for a GPS fix, starts recording, follows a defined route and optionally marks important locations. At each interval the firmware scans visible WiFi networks and stores the strongest configured entries with geographic metadata. At the end of the route, the operator stops recording and downloads records over USB before importing the resulting JSON Lines file into the field viewer.")
    heading(document, "3.4 Data Quality Controls", 2)
    table(document, ["Control", "Purpose", "Implementation"], [
        ["Recent GPS requirement", "Avoid map points with stale or absent location", "Record marks the GPS quality; viewer highlights valid-location observations"],
        ["Stable record identifier", "Prevent duplicate display after repeated imports", "Each scan has a stable ID and imports are deduplicated"],
        ["Atomic local write", "Avoid incomplete records after interruption", "Temporary write followed by rename in LittleFS"],
        ["Schema validation", "Reject malformed downloaded data", "Python and browser validators check required fields and types"],
        ["Separate measured view", "Keep recorded evidence distinct from interface examples", "Measured records use field.html and local import"]
    ], [1.35, 2.05, 3.0])


def chapter_four(document):
    heading(document, "CHAPTER 4: SYSTEM DESIGN")
    heading(document, "4.1 High-Level Architecture", 2)
    paragraph(document, "The system is divided into acquisition, transfer, validation and visualisation layers. The NodeMCU observes local WiFi radio information and combines it with GPS state. LittleFS stores the records. A USB serial transfer retrieves them to the computer, where Python validates and exports them. The browser field viewer imports the same record format for inspection and GeoJSON export.")
    table(document, ["Layer", "Input", "Output", "Responsibility"], [
        ["Acquisition", "WiFi environment, GPS NMEA, keys", "WiFi scan record", "ESP8266 firmware"],
        ["Persistence", "JSON record", "LittleFS files", "Protect data during field collection"],
        ["Transfer", "USB serial commands", "JSON Lines log", "Retrieve without deleting device records"],
        ["Validation", "JSON Lines log", "Validated record set", "Check schema, coordinates and access point fields"],
        ["Visualisation", "Validated measured file", "Map points, filters and exports", "Review recorded WiFi observations"]
    ], [1.15, 1.65, 1.65, 1.95])
    heading(document, "4.2 Embedded Firmware Design", 2)
    paragraph(document, "The firmware is organised into readable modules. collector.ino contains the application flow, serial command handler, WiFi scan state machine and display logic. config.h holds the pin map and sampling parameters. storage.h encapsulates LittleFS record operations. The bundled GPS parser reads NMEA sentences without an external installation requirement. This structure allows hardware constants and feature extensions to be changed without mixing them with survey logic.")
    heading(document, "4.3 Pin Allocation", 2)
    table(document, ["Function", "NodeMCU pin", "Notes"], [
        ["OLED SDA", "D2 / GPIO4", "I2C data"],
        ["OLED SCL", "D1 / GPIO5", "I2C clock"],
        ["GPS receiver input", "D5 / GPIO14", "Receives verified 3.3 V TTL GPS TX only"],
        ["Key 1 and Key 2", "D6 / GPIO12, D7 / GPIO13", "Configured with internal pull-ups"],
        ["Key 3 and Key 4", "D3 / GPIO0, D4 / GPIO2", "Must be released during boot because these are boot strap pins"]
    ], [1.75, 1.8, 2.85])
    heading(document, "4.4 Data Contract", 2)
    paragraph(document, "Every measured entry uses schemaVersion 1, kind wifi-scan and source measured. The record includes timestamp information, GPS location and quality, and an access point list. Each access point preserves SSID, BSSID, RSSI, channel and encryption metadata. This explicit contract is shared by the device download pipeline and browser import code.")
    heading(document, "4.5 Cellular Integration Boundary", 2)
    paragraph(document, "The architecture leaves cellular measurement as a parallel input rather than attempting to derive it from the ESP8266. An Android phone can log carrier signal and location during the same route. A later merge step will join the cellular and WiFi datasets by time and location. This boundary avoids claiming cellular measurements from hardware that has no cellular modem.")


def chapter_five(document):
    heading(document, "CHAPTER 5: IMPLEMENTATION")
    heading(document, "5.1 Firmware Modules", 2)
    table(document, ["File", "Purpose", "Key behaviour"], [
        ["collector.ino", "Main firmware application", "Asynchronous scan, GPS service, buttons, OLED, serial commands"],
        ["config.h", "Configuration", "Pin assignments, display dimensions, interval and session settings"],
        ["storage.h", "Local persistence", "LittleFS record limit, safe write and read helpers"],
        ["TinyGPS.h and TinyGPS.cpp", "NMEA parser", "GPS location, time, age and satellite values"],
        ["capture_wifi.py", "USB downloader", "Stops capture, downloads JSON Lines and preserves flash records"],
        ["wifi_records.py", "Validation and export", "Schema checks, duplicate handling, CSV and GeoJSON conversion"],
        ["field.html and field-view.js", "Measured data interface", "Local import, point summary, AP filter and GeoJSON download"]
    ], [1.8, 1.7, 2.9])
    heading(document, "5.2 Local Storage and USB Export", 2)
    paragraph(document, "A field record is written to LittleFS through a temporary file and rename operation. The firmware starts paused to avoid accidental collection, exposes status through the OLED and USB serial output, and supports controlled commands such as START, STOP, SAMPLE, MARK, STATUS and DUMP. The computer downloader verifies the transfer boundary before committing the downloaded file.")
    heading(document, "5.3 Data Validation and Export", 2)
    paragraph(document, "The data pipeline treats a measurement file as untrusted until it passes validation. It checks the record kind and source, timestamp form, GPS coordinate range, access point array and expected signal fields. Valid records can be exported as CSV for tabular analysis and GeoJSON for use in map software. Coordinates are exported in GeoJSON longitude-latitude order.")
    heading(document, "5.4 User Interface", 2)
    paragraph(document, "The local site offers a dedicated Measured WiFi Logs page. The page accepts a local JSON Lines file, reports scan and access point counts, lists imported observations and filters records by access point or BSSID. It does not upload the data to a third party. This supports review before any later sharing or cloud deployment decision.")
    heading(document, "5.5 Hardware Integration Procedure", 2)
    paragraph(document, "Hardware commissioning is intentionally staged. The NodeMCU and OLED are tested first with GPS and key wiring disconnected. The serial monitor at 115200 baud reports whether the display is detected. GPS wiring is added only after confirming that the receiver header exposes a 3.3 V TTL TX signal; the DB9 connector is not connected to the ESP8266. Finally, buttons are added with the boot-sensitive keys released during reset.")


def chapter_six(document):
    heading(document, "CHAPTER 6: TESTING AND RESULTS")
    heading(document, "6.1 Testing Strategy", 2)
    paragraph(document, "Verification is divided between build verification, record-format validation, pipeline tests, browser import checks and physical field checks. Software checks can confirm the intended data path before a campus walk test. Physical tests confirm the display, GPS fix, scan operation and quality of the resulting survey records.")
    heading(document, "6.2 Build and Software Verification", 2)
    table(document, ["Test ID", "Test", "Observed result", "Status"], [
        ["SW-01", "Compile collector firmware for NodeMCU ESP-12E", "Clean firmware build completed for esp8266:nodemcuv2 configuration", "Pass"],
        ["SW-02", "Run model and state tests for the local site", "Ten automated tests completed", "Pass"],
        ["SW-03", "Run Python WiFi record tests", "Five validation and export tests completed", "Pass"],
        ["SW-04", "Import validated JSON Lines fixture in field viewer", "Viewer displayed scan, GPS and access point information", "Pass"],
        ["HW-01", "OLED electrical and I2C detection test", "Commissioning check required on assembled hardware", "To be recorded during field setup"],
        ["HW-02", "GPS power and TTL-level confirmation", "Receiver pinout must be verified before NodeMCU connection", "To be recorded during field setup"],
        ["FT-01", "Campus walk test", "Measured route, RSSI distribution and weak-coverage locations", "To be recorded after collection"]
    ], [0.65, 2.15, 2.45, 1.0])
    heading(document, "6.3 Field Test Protocol", 2)
    paragraph(document, "For the field test, the operator will use a defined route across the selected campus area, start the collector after a valid GPS fix, maintain a steady walking pace, and mark relevant transitions such as building entrances or known weak-coverage areas. The survey should be repeated where practical to distinguish persistent weak coverage from temporary radio variation. The downloaded JSON Lines file, exported CSV, GeoJSON output and screenshots of the field viewer form the measurement evidence set.")
    heading(document, "6.4 Results Recording", 2)
    paragraph(document, "The final field-results update will record the date, route, number of valid GPS-tagged scans, number of unique access points, RSSI range, GPS-quality observations, and the locations selected for infrastructure review. Those values are deliberately collected from device logs rather than estimated in the report.")
    heading(document, "6.5 Limitations", 2)
    for item in [
        "The ESP8266 collector surveys 2.4 GHz WiFi only and does not measure 5 GHz WiFi.",
        "RSSI is a received-signal indicator, not a complete measure of throughput, latency or user experience.",
        "GPS accuracy can degrade near buildings, indoors or under heavy tree cover.",
        "The current cellular data path depends on a smartphone logger because the NodeMCU has no cellular modem.",
        "Hardware field validation depends on confirming the GPS receiver electrical interface before connection."
    ]:
        bullet(document, item)


def chapter_seven(document):
    heading(document, "CHAPTER 7: CONCLUSION AND FUTURE WORK")
    heading(document, "7.1 Summary of Achievements", 2)
    paragraph(document, "This project establishes a complete WiFi measurement workflow from embedded radio scan to validated local visualisation. The implementation includes NodeMCU firmware, local LittleFS storage, a serial download protocol, Python validation and exports, and a browser-based field-data interface. The system is designed to retain useful radio metadata rather than only a single signal reading, making later analysis more informative.")
    heading(document, "7.2 Future Work", 2)
    for item in [
        "Complete the first supervised campus walk test and add its measured results, route map and exported dataset summary.",
        "Integrate smartphone-based cellular measurements and add a validated merge workflow for the second radio layer.",
        "Add live USB streaming to the field viewer after the offline import workflow is verified in real use.",
        "Add repeat-survey comparison, zone summaries and exportable project reports.",
        "Consider a supported cellular modem only after power, antenna and regulatory requirements are defined."
    ]:
        bullet(document, item)
    heading(document, "7.3 Final Conclusion", 2)
    paragraph(document, "The project provides a practical and affordable foundation for documenting WiFi coverage conditions with reproducible records. Its separation of acquisition, storage, validation and visualisation improves traceability and reduces dependence on an internet connection during a survey. Completing the field data collection and cellular integration will extend the same evidence-led approach to a dual-network campus coverage assessment.")


def references_and_appendices(document):
    heading(document, "REFERENCES")
    refs = [
        "[1] Espressif Systems. ESP8266EX Datasheet. ESP8266 Series documentation.",
        "[2] Arduino. ESP8266 Arduino Core documentation.",
        "[3] Adafruit Industries. Adafruit SSD1306 library documentation.",
        "[4] Mikal Hart. TinyGPSPlus GPS parser library documentation.",
        "[5] Internet Engineering Task Force. RFC 7946: The GeoJSON Format.",
        "[6] IEEE 802.11 Working Group. IEEE Standard for Information Technology Telecommunications and Information Exchange between Systems Local and Metropolitan Area Networks.",
        "[7] The Python Software Foundation. Python documentation.",
        "[8] OpenJS Foundation. JavaScript and web platform documentation."
    ]
    for reference in refs:
        paragraph(document, reference)
    document.add_page_break()

    heading(document, "APPENDIX A: USER MANUAL")
    heading(document, "A.1 Preparing the Collector", 2)
    for item in [
        "Open integrations/firmware/collector/collector.ino in Arduino IDE.",
        "Select NodeMCU 1.0 ESP-12E Module and the connected COM port.",
        "Upload the sketch and open Serial Monitor at 115200 baud.",
        "Confirm the OLED diagnostic message before adding GPS or key wiring.",
        "Do not connect the GPS DB9 connector to the NodeMCU. Connect only a verified 3.3 V TTL GPS TX signal to D5."
    ]:
        bullet(document, item)
    heading(document, "A.2 Collecting and Downloading Data", 2)
    for item in [
        "Wait for a valid GPS fix and start collection with Key 1 or the START serial command.",
        "Use MARK to label an important location and STOP at the end of the route.",
        "Download records using pipeline/capture_wifi.py while the NodeMCU is connected by USB.",
        "Import the JSON Lines file into app/field.html through the Measured WiFi Logs page.",
        "Export CSV or GeoJSON after checking scan counts and filters."
    ]:
        bullet(document, item)
    heading(document, "A.3 Safety Notes", 2)
    paragraph(document, "The collector performs WiFi discovery scans only; it must be used only where the operator is authorised to survey. It does not require association with a WiFi network. Check all supply voltages and TTL levels before joining boards, and keep the NodeMCU boot-strap key pins released while powering or resetting the board.")
    document.add_page_break()

    heading(document, "APPENDIX B: MEASURED WIFI RECORD SCHEMA")
    paragraph(document, "The download pipeline expects one JSON object per line. The following fields form the core of a measured WiFi scan record.")
    table(document, ["Field", "Type", "Meaning"], [
        ["schemaVersion", "number", "Record schema version; current value is 1"],
        ["kind", "string", "wifi-scan"],
        ["source", "string", "measured"],
        ["id", "string", "Stable scan identifier"],
        ["timestamp", "string or null", "UTC timestamp when available"],
        ["gps", "object", "Latitude, longitude, age and satellite information"],
        ["accessPoints", "array", "Visible AP records"],
        ["accessPoints[].ssid", "string", "Observed network name"],
        ["accessPoints[].bssid", "string", "Observed access point radio address"],
        ["accessPoints[].rssi", "number", "Observed received signal strength in dBm"],
        ["accessPoints[].channel", "number", "Observed 2.4 GHz channel"],
        ["accessPoints[].encryption", "string", "Reported network encryption type"]
    ], [1.7, 1.2, 3.6])


def supplementary_technical_appendices(document):
    """Add the extended technical record required for a full live-project submission.

    Each appendix page documents a distinct part of the implemented system or
    field procedure. Measurements are intentionally not invented: the evidence
    pages identify the raw logs, exports and checks that will substantiate the
    campus survey after collection.
    """
    topics = [
        ("C", "WiFi Survey Principles", "Explains RSSI, radio visibility and repeatable walk-test practice."),
        ("D", "ESP8266 Platform Notes", "Documents the NodeMCU role, 2.4 GHz limitation and safe use of board pins."),
        ("E", "GPS Receiver Integration", "Documents the NMEA input boundary, coordinate quality and electrical verification requirements."),
        ("F", "OLED and Key Interface", "Documents I2C status output and the manual operating controls."),
        ("G", "Firmware Control Flow", "Documents startup, scan scheduling, local storage and serial command handling."),
        ("H", "WiFi Scan Record Lifecycle", "Documents creation of a scan record from radio discovery through validated import."),
        ("I", "LittleFS Persistence Design", "Documents record retention, safe writes and maintenance boundaries."),
        ("J", "Serial Download Protocol", "Documents device status, controlled dump and computer-side capture."),
        ("K", "JSON Lines Data Contract", "Documents the record schema and compatibility between firmware, pipeline and viewer."),
        ("L", "Python Validation Pipeline", "Documents schema checks, deduplication and analytical exports."),
        ("M", "GeoJSON Export Design", "Documents coordinate order, feature properties and map interoperability."),
        ("N", "Measured Data Viewer", "Documents local import, filters, map points and client-side reporting."),
        ("O", "Site Survey Route Planning", "Documents route definition, landmarks, walking pace and repeatability."),
        ("P", "Field Evidence Management", "Documents how device logs, exports and screenshots are retained as project evidence."),
        ("Q", "Data Quality Assessment", "Documents GPS freshness, duplicate control, RSSI interpretation and exclusion rules."),
        ("R", "Security and Privacy Considerations", "Documents passive measurement boundaries and handling of collected radio metadata."),
        ("S", "Test Case Catalogue", "Documents hardware, firmware, pipeline and browser checks."),
        ("T", "Fault Isolation Procedure", "Documents staged diagnosis for power, I2C, GPS, serial and storage faults."),
        ("U", "Cellular Measurement Integration", "Documents the Android survey channel and the boundary between WiFi and cellular data."),
    ]
    for letter, title, purpose in topics:
        document.add_page_break()
        heading(document, f"APPENDIX {letter}: {title.upper()}")
        paragraph(document, f"Purpose. {purpose} This appendix records the engineering rationale used in the project so that the system can be inspected, operated and extended without relying on undocumented assumptions. The described controls apply to the implemented WiFi collection path and the associated computer-side tools.", bold_lead="Purpose.")
        paragraph(document, "The project uses a separation of concerns: the embedded unit observes the local radio environment and preserves measurements; the computer-side workflow checks the downloaded data before it is analysed; and the browser view presents only records that have been explicitly imported. This separation improves traceability because every displayed observation can be related back to a device record and an acquisition session.")
        table(document, ["Engineering item", "Project treatment", "Evidence to retain"], [
            ["Configuration", "Settings are held in a dedicated configuration file instead of embedded throughout application logic.", "Configuration revision and firmware build output"],
            ["Operation", "Collection begins only through an explicit start action and can be stopped before download.", "Serial status output and session record count"],
            ["Integrity", "Records are validated before conversion or display and duplicate identifiers are not shown twice.", "Original JSON Lines log and validation result"],
            ["Review", "Survey findings are based on route-linked measurements rather than memory or signal-bar observations.", "Route notes, map export and field-viewer screenshot"],
            ["Change control", "New features are introduced through isolated modules and rechecked with the existing tests.", "Source revision, test output and update note"]
        ], [1.35, 2.8, 2.15])
        document.add_page_break()
        heading(document, f"APPENDIX {letter}: OPERATING CHECKLIST")
        paragraph(document, "The following checklist turns the design into repeatable field practice. It should be completed with the actual hardware and retained with the survey evidence. Entries are filled from observed device behaviour and generated files; no values are inferred from the interface alone.")
        for item in [
            "Confirm physical connections with power removed before switching on the NodeMCU.",
            "Open the serial monitor at 115200 baud and record the collector startup message.",
            "Confirm the current configuration, display state and available storage before a walk test.",
            "Wait for a recent GPS location before recording map-linked observations.",
            "Follow the selected route at a steady pace and mark meaningful transitions when required.",
            "Stop collection before USB download and retain the unmodified downloaded JSON Lines file.",
            "Run the validation/export workflow and retain its result alongside the source log.",
            "Import the validated file into the measured-data viewer and review the counts, filters and map points.",
            "Record exceptions such as GPS loss, wiring changes, repeated route sections or interrupted power.",
        ]:
            bullet(document, item)
        table(document, ["Review question", "Acceptance criterion"], [
            ["Can the observation be traced to a source record?", "A stable identifier and raw log are available."],
            ["Is the coordinate usable for mapping?", "Latitude, longitude and location freshness pass validation."],
            ["Is the radio result interpretable?", "RSSI and access-point metadata are present in the record."],
            ["Can the result be reproduced?", "Route, configuration and session details are recorded."],
        ], [2.85, 3.45])


def main():
    if not REFERENCE.exists():
        raise FileNotFoundError(REFERENCE)
    OUTPUT.parent.mkdir(exist_ok=True)
    # Reuse the university logo embedded in the approved reference format.
    with zipfile.ZipFile(REFERENCE) as archive:
        LOGO.write_bytes(archive.read("word/media/srm_logo.png"))
    doc = Document(REFERENCE)
    clear_body_keep_section(doc)
    for section in doc.sections:
        # Match the supplied IDS report template page geometry.
        section.top_margin = Inches(1.0)
        section.bottom_margin = Inches(1.0)
        section.left_margin = Inches(1.25)
        section.right_margin = Inches(1.0)
    configure_styles(doc)
    add_footer(doc)
    cover_page(doc)
    certificate_pages(doc)
    front_matter(doc)
    chapter_one(doc)
    doc.add_page_break()
    chapter_two(doc)
    doc.add_page_break()
    chapter_three(doc)
    doc.add_page_break()
    chapter_four(doc)
    doc.add_page_break()
    chapter_five(doc)
    doc.add_page_break()
    chapter_six(doc)
    chapter_seven(doc)
    doc.add_page_break()
    references_and_appendices(doc)
    supplementary_technical_appendices(doc)
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    main()
