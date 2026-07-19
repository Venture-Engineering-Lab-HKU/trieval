from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
OUTPUT = ROOT / "TriEval_Product_Report.docx"

# Base preset: standard_business_brief.
# Named override: trieval_compact_product_report.
# Letter geometry and the preset's paragraph rhythm are retained. Arial is
# used throughout. Every heading level uses the same dark green; secondary
# introductory text stays close to body size so it does not dominate the page.
INK = "202321"
CHARCOAL = "303431"
MUTED = "646965"
DARK_GREEN = "163300"
HEADING_GREEN = "1B5E20"
ACCENT = "72C654"
PAPER = "FFFFFF"
MINT = "DDF5D5"

FONT_REGULAR = "/System/Library/Fonts/Supplemental/Arial.ttf"
FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def rgb(hex_color: str) -> RGBColor:
    return RGBColor.from_string(hex_color)


def set_run_font(
    run,
    *,
    size: float,
    color: str = INK,
    bold: bool = False,
    italic: bool = False,
):
    run.font.name = "Arial"
    rpr = run._element.get_or_add_rPr()
    rpr.rFonts.set(qn("w:ascii"), "Arial")
    rpr.rFonts.set(qn("w:hAnsi"), "Arial")
    rpr.rFonts.set(qn("w:eastAsia"), "Arial")
    run.font.size = Pt(size)
    run.font.color.rgb = rgb(color)
    run.bold = bold
    run.italic = italic


def set_style_font(style, *, size: float, color: str, bold: bool = False):
    style.font.name = "Arial"
    rpr = style._element.get_or_add_rPr()
    rpr.rFonts.set(qn("w:ascii"), "Arial")
    rpr.rFonts.set(qn("w:hAnsi"), "Arial")
    rpr.rFonts.set(qn("w:eastAsia"), "Arial")
    style.font.size = Pt(size)
    style.font.color.rgb = rgb(color)
    style.font.bold = bold


def set_paragraph_controls(paragraph, *, keep_next: bool = False):
    ppr = paragraph._p.get_or_add_pPr()
    if ppr.find(qn("w:widowControl")) is None:
        ppr.append(OxmlElement("w:widowControl"))
    if keep_next and ppr.find(qn("w:keepNext")) is None:
        ppr.append(OxmlElement("w:keepNext"))


def add_page_number_field(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    placeholder = OxmlElement("w:t")
    placeholder.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instr, separate, placeholder, end])
    set_run_font(run, size=8.5, color=MUTED)


def add_hyperlink(paragraph, text: str, url: str):
    rel_id = paragraph.part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), rel_id)
    run = OxmlElement("w:r")
    rpr = OxmlElement("w:rPr")

    fonts = OxmlElement("w:rFonts")
    fonts.set(qn("w:ascii"), "Arial")
    fonts.set(qn("w:hAnsi"), "Arial")
    rpr.append(fonts)

    color_node = OxmlElement("w:color")
    color_node.set(qn("w:val"), INK)
    rpr.append(color_node)

    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    rpr.append(underline)

    size_node = OxmlElement("w:sz")
    size_node.set(qn("w:val"), "17")
    rpr.append(size_node)

    run.append(rpr)
    text_node = OxmlElement("w:t")
    text_node.text = text
    run.append(text_node)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def set_alt_text(inline_shape, description: str):
    doc_pr = inline_shape._inline.docPr
    doc_pr.set("descr", description)
    doc_pr.set("title", description)


def add_picture_with_alt(paragraph, image_path: Path, width: float, description: str):
    shape = paragraph.add_run().add_picture(str(image_path), width=Inches(width))
    set_alt_text(shape, description)


def configure_styles(doc: Document):
    styles = doc.styles

    normal = styles["Normal"]
    set_style_font(normal, size=10.5, color=INK)
    normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.12

    h1 = styles["Heading 1"]
    set_style_font(h1, size=20, color=HEADING_GREEN, bold=True)
    h1.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
    h1.paragraph_format.space_before = Pt(0)
    h1.paragraph_format.space_after = Pt(7)
    h1.paragraph_format.line_spacing = 1.0
    h1.paragraph_format.keep_with_next = True

    h2 = styles["Heading 2"]
    set_style_font(h2, size=11.5, color=HEADING_GREEN, bold=True)
    h2.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
    h2.paragraph_format.space_before = Pt(9)
    h2.paragraph_format.space_after = Pt(3)
    h2.paragraph_format.line_spacing = 1.0
    h2.paragraph_format.keep_with_next = True

    h3 = styles["Heading 3"]
    set_style_font(h3, size=10.5, color=HEADING_GREEN, bold=True)
    h3.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
    h3.paragraph_format.space_before = Pt(7)
    h3.paragraph_format.space_after = Pt(2)
    h3.paragraph_format.line_spacing = 1.0
    h3.paragraph_format.keep_with_next = True

    def add_style(
        name: str,
        *,
        size: float,
        color: str = INK,
        bold: bool = False,
        italic: bool = False,
        before: float = 0,
        after: float = 5,
        line: float = 1.0,
        alignment=WD_ALIGN_PARAGRAPH.LEFT,
    ):
        style = styles[name] if name in styles else styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
        set_style_font(style, size=size, color=color, bold=bold)
        style.font.italic = italic
        pf = style.paragraph_format
        pf.alignment = alignment
        pf.space_before = Pt(before)
        pf.space_after = Pt(after)
        pf.line_spacing = line
        return style

    add_style(
        "Cover Brand",
        size=36,
        color=HEADING_GREEN,
        bold=True,
        after=12,
        alignment=WD_ALIGN_PARAGRAPH.CENTER,
    )
    cover_title = add_style(
        "Cover Title",
        size=44,
        color=HEADING_GREEN,
        bold=True,
        after=18,
        line=1.0,
        alignment=WD_ALIGN_PARAGRAPH.CENTER,
    )
    cover_title.paragraph_format.keep_with_next = True
    add_style(
        "Cover Subtitle",
        size=15.5,
        color=MUTED,
        after=0,
        line=1.15,
        alignment=WD_ALIGN_PARAGRAPH.CENTER,
    )
    add_style("Section Intro", size=10.5, color=HEADING_GREEN, after=9, line=1.12)
    add_style("Source Note", size=8.3, color=MUTED, after=5, line=1.05)
    add_style(
        "Figure Caption",
        size=8.5,
        color=MUTED,
        after=8,
        line=1.0,
        alignment=WD_ALIGN_PARAGRAPH.CENTER,
    )
    add_style("Reference", size=8.5, after=4, line=1.05)


def configure_page(doc: Document):
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(0.9)
    section.bottom_margin = Inches(0.9)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)
    section.different_first_page_header_footer = True

    for paragraph in section.header.paragraphs:
        paragraph.text = ""
    for paragraph in section.first_page_header.paragraphs:
        paragraph.text = ""

    footer_p = section.footer.paragraphs[0]
    footer_p.text = ""
    footer_p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    footer_p.paragraph_format.space_before = Pt(0)
    footer_p.paragraph_format.space_after = Pt(0)
    add_page_number_field(footer_p)

    section.first_page_footer.paragraphs[0].text = ""


def add_page_title(doc: Document, title: str, intro: str | None = None):
    paragraph = doc.add_paragraph(style="Heading 1")
    paragraph.add_run(title)
    set_paragraph_controls(paragraph, keep_next=True)
    if intro:
        intro_p = doc.add_paragraph(intro, style="Section Intro")
        set_paragraph_controls(intro_p)


def add_h2(doc: Document, title: str):
    heading = doc.add_paragraph(title, style="Heading 2")
    set_paragraph_controls(heading, keep_next=True)
    return heading


def add_body(doc: Document, text: str, *, bold: bool = False):
    paragraph = doc.add_paragraph()
    run = paragraph.add_run(text)
    if bold:
        set_run_font(run, size=10.5, color=HEADING_GREEN, bold=True)
    set_paragraph_controls(paragraph)
    return paragraph


def add_source_note(doc: Document, text: str):
    paragraph = doc.add_paragraph(text, style="Source Note")
    set_paragraph_controls(paragraph)


def add_reference(doc: Document, text: str, link_text: str, url: str):
    paragraph = doc.add_paragraph(style="Reference")
    paragraph.alignment = WD_ALIGN_PARAGRAPH.LEFT
    paragraph.paragraph_format.left_indent = Inches(0.22)
    paragraph.paragraph_format.first_line_indent = Inches(-0.22)
    paragraph.add_run(text)
    paragraph.add_run(" ")
    add_hyperlink(paragraph, link_text, url)
    set_paragraph_controls(paragraph)


def draw_centered(draw, center_x: int, y: int, text: str, font, fill):
    box = draw.textbbox((0, 0), text, font=font)
    width = box[2] - box[0]
    draw.text((center_x - width / 2, y), text, font=font, fill=fill)


def draw_centered_multiline(draw, center_x: int, y: int, text: str, font, fill):
    box = draw.multiline_textbbox((0, 0), text, font=font, spacing=6, align="center")
    width = box[2] - box[0]
    draw.multiline_text(
        (center_x - width / 2, y),
        text,
        font=font,
        fill=fill,
        spacing=6,
        align="center",
    )


def create_workflow() -> Path:
    ASSETS.mkdir(parents=True, exist_ok=True)
    path = ASSETS / "report_workflow.png"
    image = Image.new("RGB", (1800, 470), f"#{PAPER}")
    draw = ImageDraw.Draw(image)
    title_font = ImageFont.truetype(FONT_BOLD, 38)
    body_font = ImageFont.truetype(FONT_REGULAR, 23)

    points = [140, 520, 900, 1280, 1660]
    stages = [
        ("COLLECT", "Submission\nmaterials"),
        ("CONFIGURE", "Profiles, rubrics\nand weights"),
        ("EVALUATE", "AI, human or\ncombined review"),
        ("EXPLAIN", "Evidence and\nrecommended actions"),
        ("COMPARE", "Teams, batches\nand results"),
    ]

    line_y = 220
    draw.line((points[0], line_y, points[-1], line_y), fill=f"#{ACCENT}", width=6)
    draw.polygon(
        [
            (points[-1] + 25, line_y),
            (points[-1] - 2, line_y - 14),
            (points[-1] - 2, line_y + 14),
        ],
        fill=f"#{ACCENT}",
    )

    for x, (title, detail) in zip(points, stages):
        draw.ellipse((x - 12, line_y - 12, x + 12, line_y + 12), fill=f"#{HEADING_GREEN}")
        draw_centered(draw, x, 72, title, title_font, f"#{HEADING_GREEN}")
        draw_centered_multiline(draw, x, 267, detail, body_font, f"#{MUTED}")

    image.save(path, quality=95)
    return path


def build_document():
    workflow = create_workflow()
    doc = Document()
    configure_styles(doc)
    configure_page(doc)

    props = doc.core_properties
    props.title = "TriEval Product Report"
    props.subject = "Current capabilities, operating model, evidence, and development priorities"
    props.author = "TriEval"
    props.keywords = "startup evaluation, review workflow, evidence-backed feedback, product report"

    # Page 1 - minimal white editorial cover. The restrained title stack is
    # the full cover: brand, document type, and one short product slogan.
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(175)
    doc.add_paragraph("TRIEVAL", style="Cover Brand")
    doc.add_paragraph("PRODUCT REPORT", style="Cover Title")
    doc.add_paragraph(
        "Evaluate with structure. Decide with evidence.",
        style="Cover Subtitle",
    )

    # Page 2 - executive summary
    doc.add_page_break()
    add_page_title(
        doc,
        "Executive Summary",
        "This report describes what TriEval is today, how the review model works, and where the product can develop next.",
    )
    add_h2(doc, "Purpose")
    add_body(
        doc,
        "Startup programs need to assess submissions that arrive in different formats, at different levels of completeness, and for different purposes. A competition may be selecting finalists, an accelerator may be planning support, and a mentor may be trying to identify the next evidence a founder should produce. In each case, the work requires more than assigning a score: reviewers need a shared standard, access to the underlying evidence, and a way to explain why one judgment differs from another.",
    )
    add_h2(doc, "Current product")
    add_body(
        doc,
        "TriEval is a startup review and feedback workspace. It brings PDFs, images, videos, links, and example materials into one review context; applies reusable profiles, rubrics, weights, and reviewer perspectives; supports AI, human, or combined evaluation; and produces reports with strengths, concerns, actions, rubric detail, evidence references, and reviewer comparison. Team workspaces, batch review groups, analytics-style views, rankings, and CSV export extend the same process across multiple submissions.",
    )
    add_body(
        doc,
        "The product is designed to structure judgment rather than replace it. Review criteria are defined before comparison, distinct perspectives remain visible, and consequential decisions stay with the people responsible for the program. Assistant features help users navigate the workspace and improve review configurations, while human approval remains necessary before generated profiles, rubrics, reviewer groups, or prompt changes are saved.",
    )
    add_h2(doc, "Report finding")
    add_body(
        doc,
        "TriEval's strongest role is as an operating layer for startup review: it connects fragmented material, explicit criteria, multiple perspectives, evidence-backed explanation, and portfolio-level comparison. The near-term opportunity is to make completed reports more useful after evaluation through grounded follow-up, targeted mentorship, better intake, and more reliable program-scale operations.",
    )
    add_body(
        doc,
        "In concise terms: TriEval helps startup programs and reviewers turn messy startup materials into structured, evidence-backed feedback so teams can make clearer decisions and founders can understand what to improve next.",
        bold=True,
    )

    # Page 3 - context and requirements
    doc.add_page_break()
    add_page_title(
        doc,
        "Review Context and Core Requirements",
        "Startup review becomes unreliable when evidence, standards, and reviewer reasoning are separated from the final result.",
    )
    add_h2(doc, "Why review becomes difficult")
    add_body(
        doc,
        "Founders rarely submit a uniform package. One application may contain a polished deck and product video; another may rely on a short document, external links, or screenshots. Reviewers then move between folders, email threads, spreadsheets, and private notes to reconstruct the submission. This fragmentation consumes time and makes it harder to confirm which claim, chart, or source actually supported a conclusion.",
    )
    add_body(
        doc,
        "The standard also changes by context. A seed investor, grant panel, university competition, and accelerator do not need the same rubric or weighting. When that context remains implicit, reviewers apply different definitions of quality without realizing it. The resulting score may appear precise even though the underlying questions, evidence thresholds, and priorities were never aligned.",
    )
    add_h2(doc, "What a credible process must preserve")
    add_body(
        doc,
        "A dependable process begins by defining the purpose of the review, the criteria, the relative weights, and the relevant reviewer perspectives. It then keeps the supporting material available while each judgment is formed. This does not eliminate disagreement; it makes disagreement interpretable. A committee can see whether reviewers differ because of risk tolerance, market assumptions, missing evidence, or a genuinely distinctive idea.",
    )
    add_body(
        doc,
        "Traceability is equally important. A useful report should show how a conclusion connects to the rubric and to the submission itself. That allows a reviewer to challenge the reasoning, a program manager to explain a selection decision, and a founder to understand what proof or communication gap should be addressed next.",
    )
    add_h2(doc, "Why scores alone are insufficient")
    add_body(
        doc,
        "Scores are helpful for sorting and comparison, especially across large cohorts, but they are a compressed output. They do not explain what was persuasive, what remains uncertain, or how the founder should respond. TriEval therefore treats scoring as one part of a broader review record that also includes evidence, narrative feedback, recommended actions, and reviewer variation. The aim is not only to rank submissions, but to make the result defensible and useful.",
    )

    # Page 4 - current system
    doc.add_page_break()
    add_page_title(
        doc,
        "The Current TriEval System",
        "The product connects five functions that are usually spread across several review tools.",
    )
    add_h2(doc, "Collect")
    add_body(
        doc,
        "TriEval accepts startup material in the forms programs commonly receive: PDFs, images, video files, video links, and example content. Submissions remain associated with the relevant team or workspace so reviewers can return to the evidence without rebuilding the application from separate folders and messages. This shared context is the foundation for consistent review and later comparison.",
    )
    add_h2(doc, "Configure")
    add_body(
        doc,
        "Reusable evaluation profiles define what the review is trying to determine. Programs can create custom rubrics, score weights, prompts, and reviewer personas that reflect their stage, mandate, and selection criteria. The dashboard assistant helps users find the right workflow, while the profile assistant supports the creation and improvement of review configurations without forcing every ordinary product question into a setup task.",
    )
    add_h2(doc, "Evaluate")
    add_body(
        doc,
        "A submission can be reviewed by AI, by human reviewers, or through a combined process. Different perspectives may emphasize market, product, traction, team, execution, or risk. Keeping those views distinct is important because startup quality is multi-dimensional; one aggregate judgment can conceal the assumptions that produced it.",
    )
    add_h2(doc, "Explain")
    add_body(
        doc,
        "Evaluation reports connect the score to an explanation. They surface strengths, concerns, recommended actions, rubric-level detail, supporting evidence, and comparisons between reviewers. This gives a selection team more context for discussion and gives the founder a clearer account of what should be improved, clarified, or validated.",
    )
    add_h2(doc, "Compare")
    add_body(
        doc,
        "Batch review groups support the program reality that many submissions must be assessed together. Teams can inspect rankings, score distributions, and analytics-style views, then export results to CSV for further reporting or coordination. The comparison layer is most useful when it preserves the evidence and reasoning behind each result instead of reducing the cohort to a single leaderboard.",
    )
    add_body(
        doc,
        "Together, these functions make TriEval more than a pitch scoring interface. They form a reusable review environment that can support selection, feedback, program discussion, and later mentorship.",
    )

    # Page 5 - operating model and governance
    doc.add_page_break()
    add_page_title(
        doc,
        "Operating Model and Review Governance",
        "The workflow is sequential, but judgment and accountability remain visible throughout it.",
    )
    figure = doc.add_paragraph()
    figure.alignment = WD_ALIGN_PARAGRAPH.CENTER
    figure.paragraph_format.space_before = Pt(8)
    figure.paragraph_format.space_after = Pt(2)
    add_picture_with_alt(
        figure,
        workflow,
        6.5,
        "Five-stage TriEval operating model: collect submission materials, configure profiles and rubrics, evaluate with AI or human reviewers, explain with evidence and actions, and compare teams or batches.",
    )
    doc.add_paragraph(
        "Figure 1. The five connected functions in a TriEval review.",
        style="Figure Caption",
    )
    add_h2(doc, "Review sequence")
    add_body(
        doc,
        "The sequence begins with material and context rather than a score. A program first gathers the relevant submission, then selects or creates the evaluation profile that defines the review. AI and human perspectives can be applied within that shared standard. Only after the evidence and perspectives are preserved does the system assemble an explanation and support comparison across a cohort.",
    )
    add_body(
        doc,
        "This ordering matters because it prevents the result from becoming detached from the question the program needs to answer. The same startup may be suitable for a teaching program, too early for an investment committee, and promising for a technical accelerator. The configuration provides that context; the report records how the submission performed within it.",
    )
    add_h2(doc, "Human accountability")
    add_body(
        doc,
        "TriEval can reduce repetitive reading, evidence organization, and feedback drafting, but it does not own a consequential selection, funding, or progression decision. Reviewers can inspect the underlying reasoning, compare perspectives, add their own judgment, and discuss uncertainty before the program acts. Human review is therefore part of the operating model rather than an exception added after automation.",
    )
    add_h2(doc, "Control and change approval")
    add_body(
        doc,
        "Review configurations shape outcomes, so changes to profiles, rubrics, reviewer groups, and prompts require clear ownership. Assistant-generated suggestions can help a user draft or refine these controls, but they should not be silently saved or applied. Explicit approval protects the integrity of the review and makes it possible to explain which standard governed a decision.",
    )

    # Page 6 - practical value
    doc.add_page_break()
    add_page_title(
        doc,
        "Practical Value by Audience",
        "The same review record serves different needs for program operators, reviewers, founders, and institutional partners.",
    )
    add_h2(doc, "Program teams")
    add_body(
        doc,
        "Program managers need to organize intake, align reviewers, compare submissions, and communicate decisions. TriEval gives them a reusable structure for those tasks. Profiles and rubrics make the standard explicit; batch groups and analytics-style views support cohort review; and evidence-backed reports create a record that can be revisited during selection meetings, feedback sessions, or later program reporting.",
    )
    add_body(
        doc,
        "The operational benefit is not simply faster scoring. It is reduced coordination friction. The program can spend less effort reconciling spreadsheets and private notes and more effort discussing the cases where evidence is incomplete, reviewers disagree, or a founder may benefit from a different form of support.",
    )
    add_h2(doc, "Reviewers and mentors")
    add_body(
        doc,
        "Reviewers receive an explicit purpose and rubric before they assess a submission. They can inspect the material, record their own judgment, and compare it with other perspectives without losing the distinctions between them. For mentors, the report provides a starting point for a more focused conversation: which claim needs proof, which part of the story is unclear, and which next action would most improve the founder's position.",
    )
    add_h2(doc, "Founders")
    add_body(
        doc,
        "Founders benefit when the output explains rather than merely ranks. A useful report identifies what reviewers found convincing, where the evidence was weak, which concerns were shared, and where perspectives diverged. Recommended actions help translate evaluation into revision, preparation, or validation work. This is especially important when a founder does not progress, because the feedback can still create value after the decision.",
    )
    add_h2(doc, "Selection committees and institutional partners")
    add_body(
        doc,
        "Committees and collaborators often need a process that can be explained to participants and audited internally. TriEval does not make a process fair simply by using a rubric, but it can make the chosen criteria, reviewer inputs, evidence references, and decision discussion easier to inspect. That visibility supports better governance and gives partners a clearer understanding of how the program reached its conclusions.",
    )
    add_h2(doc, "Shared value")
    add_body(
        doc,
        "Across these audiences, the common benefit is continuity. The material, criteria, perspectives, report, and follow-up remain connected. That continuity is what allows a review to support both a near-term decision and a later learning conversation.",
    )

    # Page 7 - evidence
    doc.add_page_break()
    add_page_title(
        doc,
        "Research Evidence and Interpretation",
        "External research supports the report's design rationale; it does not establish TriEval's own impact without product-level measurement.",
    )
    add_h2(doc, "Structured program design matters")
    add_body(
        doc,
        "A global study covering 8,580 startups, 408 accelerators, and 176 countries found that accelerator design choices were associated with differences in startup performance. The practical implication is that review design should be treated as part of program design, not as a neutral administrative step.",
    )
    add_source_note(doc, "Source: Assenova and Amit (2024).")
    add_h2(doc, "Criteria should be defined and multi-dimensional")
    add_body(
        doc,
        "Guidance developed for accelerator selection emphasizes predefined criteria and attention to both growth potential and risk. This supports the use of explicit rubrics and several dimensions of assessment rather than loose, single-factor judgment.",
    )
    add_source_note(doc, "Source: Village Capital, IFC, and We-Fi (2023).")
    add_h2(doc, "Multiple perspectives improve interpretation")
    add_body(
        doc,
        "Peer-review evidence indicates that reliability generally improves as more reviewers contribute, although more review also creates cost and coordination demands. Research on venture competitions adds an important qualification: disagreement may be informative, particularly when an idea is novel or difficult to interpret. A useful system should therefore show both consensus and spread.",
    )
    add_source_note(doc, "Sources: UK Research and Innovation (2023); Gius (2025).")
    add_h2(doc, "AI is most useful on repetitive document work")
    add_body(
        doc,
        "A randomized Microsoft study found that participants completed document tasks 12 percent faster with Copilot, while a cross-government experiment also reported meaningful time savings alongside adoption and quality caveats. The relevant lesson for TriEval is to reduce repetitive reading, searching, organizing, and drafting while leaving accountable judgment with people.",
    )
    add_source_note(doc, "Sources: Dillon et al. (2025); Government Digital Service (2025).")
    add_h2(doc, "Evaluation is more valuable when it leads to support")
    add_body(
        doc,
        "Research on early-stage mentoring links additional mentor time with stronger fundraising and survival outcomes. This does not mean automated follow-up will produce the same effect. It does support the broader product direction: a completed review should help a mentor and founder identify the next question, missing evidence, or improvement priority.",
    )
    add_source_note(doc, "Source: Sariri (2025).")
    add_h2(doc, "Interpretation limit")
    add_body(
        doc,
        "These sources justify design choices, not claims of proven TriEval impact. Product evidence must come from measured use: review completion, report usefulness, evidence coverage, human overrides, reviewer agreement, follow-up engagement, and the quality of revised submissions.",
    )

    # Page 8 - development priorities
    doc.add_page_break()
    add_page_title(
        doc,
        "Development Priorities and Measurement",
        "Future work should deepen the existing review model and improve program operations without broadening TriEval into a generic assistant.",
    )
    add_h2(doc, "Report-grounded follow-up")
    add_body(
        doc,
        "The main product direction is a mentor and evaluator experience grounded in the completed report. A founder or reviewer should be able to ask why traction was scored low, what evidence is missing, which slides need attention, what a selected reviewer perspective emphasized, or what question might arise in a live discussion. The response should cite the saved review and submission context rather than inventing a new assessment or speaking as if a real judge were present.",
    )
    add_h2(doc, "Faster intake and review setup")
    add_body(
        doc,
        "A document insight or pre-check view can help users examine a deck or PDF before a full evaluation. Useful outputs include page count, missing sections, evidence located for rubric areas, unsupported claims, and the presence of charts or process diagrams. A related requirement-to-rubric builder can convert application instructions, grant criteria, or course requirements into a draft checklist that a person reviews before use.",
    )
    add_h2(doc, "Program-scale operations")
    add_body(
        doc,
        "Connected Google Drive folders or Google Sheets can extend the current batch model by reducing manual upload and data-entry work. Background evaluation, completion notifications, failure visibility, and safe retry paths are equally important: program users should be able to start a large review cycle, leave the page, and return to a clear record of completed and failed items.",
    )
    add_h2(doc, "Controlled processing")
    add_body(
        doc,
        "Privacy-sensitive organizations may eventually require local or private processing. This should remain a specialist deployment option rather than the centre of the product narrative. The core report continues to be about structured review, evidence, explanation, and mentorship; deployment choices support that value but do not define it.",
    )
    add_h2(doc, "Measurement priorities")
    add_body(
        doc,
        "The next product phase should establish a baseline before making impact claims. Useful measures include the number of submissions and completed reports, submission-to-report time, profile and rubric use, human review completion, reviewer disagreement, evidence coverage, human overrides, batch completion and failure rates, CSV export, report follow-up questions, and the number of founders who submit an improved version after feedback.",
    )
    add_body(
        doc,
        "These measures should be interpreted by program and review type. A faster report is not automatically better, and high reviewer agreement is not always the goal. The strongest measurement plan combines operational efficiency with evidence quality, reviewer confidence, founder usefulness, and transparent human decision-making.",
    )

    # Page 9 - conclusion and references
    doc.add_page_break()
    add_page_title(
        doc,
        "Conclusion",
        "TriEval's value lies in connecting the full review record, not in producing a score more quickly.",
    )
    add_body(
        doc,
        "Startup review is difficult because the inputs, standards, and perspectives are rarely uniform. Programs must compare teams while also accounting for incomplete evidence, different reviewer priorities, and the need to explain a decision. A score can summarize part of that work, but it cannot preserve the reasoning by itself.",
    )
    add_body(
        doc,
        "TriEval addresses this gap through a connected system for collection, configuration, evaluation, explanation, and comparison. It gives programs a way to define the review before scoring, keep distinct perspectives visible, connect judgments to evidence, and work across a cohort without discarding the context behind each result. Human reviewers and program owners remain responsible for consequential decisions and for changes to the standards that shape those decisions.",
    )
    add_body(
        doc,
        "The product's next opportunity is to make the report a living basis for improvement. Grounded follow-up can help a founder understand a score, help a mentor focus the next conversation, and help a program identify what evidence is still missing. Better intake, background operations, and measurement can make the same model more reliable at program scale.",
    )
    add_body(
        doc,
        "The direction is therefore straightforward: evaluate with structure, explain with evidence, preserve human accountability, and use the result to improve what happens next.",
        bold=True,
    )

    add_h2(doc, "References")
    add_reference(
        doc,
        "Assenova, V. A., and Amit, R. (2024). Poised for growth: Exploring the relationship between accelerator program design and startup performance. Strategic Management Journal.",
        "DOI",
        "https://doi.org/10.1002/smj.3581",
    )
    add_reference(
        doc,
        "Dillon, E., Jaffe, S., Peng, S., and Cambon, A. (2025). Early Impacts of M365 Copilot. Microsoft Research, MSR-TR-2025-18.",
        "Research report",
        "https://www.microsoft.com/en-us/research/publication/early-impacts-of-m365-copilot/",
    )
    add_reference(
        doc,
        "Gius, L. (2025). Disagreement Predicts Startup Success: Evidence from Venture Competitions. Strategy Science, 10(2), 93-108.",
        "DOI",
        "https://doi.org/10.1287/stsc.2024.0169",
    )
    add_reference(
        doc,
        "Government Digital Service. (2025). Microsoft 365 Copilot Experiment: Cross-Government Findings Report.",
        "Official report",
        "https://www.gov.uk/government/publications/microsoft-365-copilot-experiment-cross-government-findings-report",
    )
    add_reference(
        doc,
        "Sariri, A. (2025). The Economics of Advice: Evidence from Start-up Mentoring. Management Science, 71(12), 10022-10046.",
        "DOI",
        "https://doi.org/10.1287/mnsc.2024.05115",
    )
    add_reference(
        doc,
        "UK Research and Innovation. (2023). Review of Peer Review: June 2023.",
        "Official report",
        "https://www.ukri.org/publications/review-of-peer-review/review-of-peer-review-june-2023/",
    )
    add_reference(
        doc,
        "Village Capital, International Finance Corporation, and Women Entrepreneurs Finance Initiative. (2023). Smarter Systems: How Tweaking Your Diligence Process Can Unlock Overlooked Opportunities.",
        "Implementation guide",
        "https://www.ifc.org/content/dam/ifc/doc/2023-delta/3-smarter-systems-accelerator-implementation-guide-optm.pdf",
    )
    add_source_note(
        doc,
        "Evidence note: the references support the report's design rationale and do not constitute causal evidence of TriEval's own impact.",
    )

    doc.settings.update_fields_on_open = True
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build_document()
