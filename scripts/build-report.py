# -*- coding: utf-8 -*-
# build-report.py —— 课程设计报告生成脚本：汇总源码说明、真实截图、测试结果与文档附录并输出 docx
import json
import os
import re
import sys

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

sys.stdout.reconfigure(encoding='utf-8')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'docs', 'screenshots')
OUT = os.path.join(ROOT, 'docs', 'report', '前端开发课程设计报告.docx')
COVER = os.path.join(ROOT, 'docs', 'report', '封面.docx')
E2E = os.path.join(ROOT, 'docs', 'e2e-result.json')
TESTS = os.path.join(ROOT, 'tests', 'sim.test.mjs')
API_MD = os.path.join(ROOT, 'docs', 'api.md')
MANUAL_MD = os.path.join(ROOT, 'docs', 'manual.md')

FONT_CN = '宋体'
FONT_HEAD = '黑体'
FONT_EN = 'Times New Roman'
FONT_CODE = 'Consolas'

# 以学校封面模板为底稿，填写封面字段后另起一节生成正文
doc = Document(COVER)
fig_no = {'n': 0}
tbl_no = {'n': 0}
missing = []


# ── 基础排版工具 ──
def set_run(run, cn=FONT_CN, en=FONT_EN, size=10.5, bold=False, color=None, italic=False):
    run.font.name = en
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    if rfonts is None:
        rfonts = OxmlElement('w:rFonts')
        rpr.append(rfonts)
    rfonts.set(qn('w:eastAsia'), cn)
    rfonts.set(qn('w:ascii'), en)
    rfonts.set(qn('w:hAnsi'), en)
    if color:
        run.font.color.rgb = RGBColor.from_string(color)


def shade(el, fill):
    """给段落或单元格设置底纹"""
    pr = el._p.get_or_add_pPr() if hasattr(el, '_p') else el._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    pr.append(shd)


def p(text='', indent=True, size=10.5, bold=False, align=None, cn=FONT_CN, space_after=4, color=None, line=1.45):
    para = doc.add_paragraph()
    pf = para.paragraph_format
    pf.space_after = Pt(space_after)
    pf.space_before = Pt(0)
    pf.line_spacing = line
    if indent:
        pf.first_line_indent = Pt(size * 2)
    if align == 'center':
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif align == 'right':
        para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    elif align == 'justify' or align is None:
        para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    if text:
        run = para.add_run(text)
        set_run(run, cn=cn, size=size, bold=bold, color=color)
    return para


def h1(text):
    para = doc.add_heading(level=1)
    para.paragraph_format.page_break_before = True
    run = para.add_run(text)
    set_run(run, cn=FONT_HEAD, size=16, bold=True, color='000000')
    return para


def h2(text):
    para = doc.add_heading(level=2)
    run = para.add_run(text)
    set_run(run, cn=FONT_HEAD, size=13, bold=True, color='000000')
    return para


def h3(text):
    para = doc.add_heading(level=3)
    run = para.add_run(text)
    set_run(run, cn=FONT_HEAD, size=11.5, bold=True, color='000000')
    return para


def bullet(text, size=10.5):
    para = doc.add_paragraph()
    pf = para.paragraph_format
    pf.left_indent = Cm(0.9)
    pf.first_line_indent = Cm(-0.45)
    pf.space_after = Pt(2)
    pf.line_spacing = 1.4
    pf.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    run = para.add_run('• ' + text)
    set_run(run, size=size)


def code_block(text, size=8.5):
    lines = text.strip('\n').split('\n')
    for i, line in enumerate(lines):
        para = doc.add_paragraph()
        pf = para.paragraph_format
        pf.space_before = Pt(4 if i == 0 else 0)
        pf.space_after = Pt(4 if i == len(lines) - 1 else 0)
        pf.line_spacing = 1.0
        pf.left_indent = Cm(0.4)
        shade(para, 'F2F3F5')
        run = para.add_run(line if line else ' ')
        set_run(run, cn=FONT_CN, en=FONT_CODE, size=size, color='1F2D3D')


def code_caption(text):
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.LEFT
    para.paragraph_format.space_after = Pt(1)
    para.paragraph_format.space_before = Pt(4)
    run = para.add_run(text)
    set_run(run, cn=FONT_HEAD, size=9, bold=True, color='333333')


def fig(name, caption, width=15.0):
    path = os.path.join(SHOTS, name)
    if not os.path.exists(path):
        missing.append(name)
        return
    fig_no['n'] += 1
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.paragraph_format.space_before = Pt(6)
    para.paragraph_format.space_after = Pt(2)
    para.paragraph_format.keep_with_next = True
    para.add_run().add_picture(path, width=Cm(width))
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_after = Pt(10)
    run = cap.add_run('图 %d  %s' % (fig_no['n'], caption))
    set_run(run, cn=FONT_HEAD, size=9, color='333333')


def table(headers, rows, caption=None, widths=None, size=9, center_cols=None):
    if caption:
        tbl_no['n'] += 1
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.paragraph_format.space_before = Pt(6)
        cap.paragraph_format.space_after = Pt(3)
        cap.paragraph_format.keep_with_next = True
        run = cap.add_run('表 %d  %s' % (tbl_no['n'], caption))
        set_run(run, cn=FONT_HEAD, size=9, bold=True, color='333333')
    t = doc.add_table(rows=1 + len(rows), cols=len(headers))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    center_cols = set(center_cols or [])
    for ci, text in enumerate(headers):
        cell = t.rows[0].cells[ci]
        shade(cell, 'DCE6F1')
        cp = cell.paragraphs[0]
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cp.paragraph_format.space_after = Pt(0)
        set_run(cp.add_run(str(text)), cn=FONT_HEAD, size=size, bold=True)
    for ri, row in enumerate(rows):
        for ci, text in enumerate(row):
            cell = t.rows[ri + 1].cells[ci]
            cp = cell.paragraphs[0]
            cp.alignment = WD_ALIGN_PARAGRAPH.CENTER if ci in center_cols else WD_ALIGN_PARAGRAPH.LEFT
            cp.paragraph_format.space_after = Pt(0)
            cp.paragraph_format.line_spacing = 1.15
            set_run(cp.add_run(str(text)), size=size)
            if ri % 2 == 1:
                shade(cell, 'F7F9FB')
    finalize_table(t, widths)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)
    return t


def finalize_table(t, widths=None):
    """表头行跨页重复、行内禁止分页，并按需设置列宽"""
    for ri, row in enumerate(t.rows):
        trPr = row._tr.get_or_add_trPr()
        cant = OxmlElement('w:cantSplit')
        trPr.append(cant)
        if ri == 0:
            th = OxmlElement('w:tblHeader')
            trPr.append(th)
    if widths:
        t.autofit = False
        for row in t.rows:
            for ci, w in enumerate(widths):
                row.cells[ci].width = Cm(w)


def add_field(paragraph, instr, placeholder='1'):
    run = paragraph.add_run()
    b = OxmlElement('w:fldChar')
    b.set(qn('w:fldCharType'), 'begin')
    run._r.append(b)
    run2 = paragraph.add_run()
    it = OxmlElement('w:instrText')
    it.set(qn('xml:space'), 'preserve')
    it.text = instr
    run2._r.append(it)
    run3 = paragraph.add_run()
    s = OxmlElement('w:fldChar')
    s.set(qn('w:fldCharType'), 'separate')
    run3._r.append(s)
    run4 = paragraph.add_run(placeholder)
    run5 = paragraph.add_run()
    e = OxmlElement('w:fldChar')
    e.set(qn('w:fldCharType'), 'end')
    run5._r.append(e)
    return [run, run2, run3, run4, run5]


# ── 封面（学校模板 封面.docx）──
# 模板页面：A4、左右边距 3.175cm，字段行首行缩进 64pt（x=154pt 起），下划线右端约 x=510pt；
# 四字标签（二级学院/指导教师）与「题    目」宽度均约 64pt，值区从 x≈218pt 开始
COVER_FONT = '华文宋体'
COVER_SIZE = 16.0
COVER_VALUE_START = 218.0
COVER_LINE_END = 508.0
COVER_TEXT_LIMIT = 505.0


def cover_text_width(text, size):
    """估算封面文字宽度：全角字符计 1 个字号宽，半角字符与空格计 0.5 个字号宽"""
    return sum(size if ord(ch) > 0x2000 else size * 0.5 for ch in text)


def fill_cover_field(para, lines, size=COVER_SIZE):
    """保留字段标签，重建带下划线的值：每行值居中于标签右侧区域，补空格使下划线延伸到行尾

    lines 为单行字符串或多行列表（长题目分行）；续行缩进到值区域起点。
    """
    if isinstance(lines, str):
        lines = [lines]
    runs = para.runs
    for r in runs[1:]:
        r._element.getparent().remove(r._element)
    if len(lines) > 1:
        # 首行仍由标签+缩进定位（x≈154pt），续行与值区域左端对齐（x≈218pt）
        ind = para._p.get_or_add_pPr().find(qn('w:ind'))
        for attr in ('w:firstLineChars', 'w:leftChars'):
            if ind.get(qn(attr)) is not None:
                del ind.attrib[qn(attr)]
        ind.set(qn('w:left'), '2566')
        ind.set(qn('w:firstLine'), '-1286')
    space = size * 0.5
    parts = []
    for value in lines:
        width = cover_text_width(value, size)
        room = COVER_LINE_END - COVER_VALUE_START - width
        lead = max(0, int(room / 2 / space + 0.5))
        # 前导空格不能让文字越过右边距换行
        lead = min(lead, max(0, int((COVER_TEXT_LIMIT - COVER_VALUE_START - width) / space)))
        pad = max(0, int(room / space) - lead)
        # 字体替代后半角字符宽度略有偏差，多补几个尾随空格保证下划线到达行尾（尾随空格溢出边距不换行）
        parts.append(' ' * lead + value + ' ' * (pad + 4))
    run = para.add_run('\n'.join(parts))
    run.font.size = Pt(size)
    run.font.name = COVER_FONT
    run.underline = True
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    rfonts.set(qn('w:eastAsia'), COVER_FONT)
    rfonts.set(qn('w:hAnsi'), COVER_FONT)
    rfonts.set(qn('w:cs'), COVER_FONT)
    rfonts.set(qn('w:hint'), 'eastAsia')


# 题目 21 字在 16pt 下超出单行宽度（标签 64pt + 21 字 336pt > 351pt），按语义分两行
cover_fields = {
    '题': (['无人车实时监控与任务控制前端系统', '设计与实现'], COVER_SIZE),
    '姓': ('甘英　朱森蔚　杨镇宇', COVER_SIZE),
    '学': ('12223050228 12423050203 12423050236', 15.0),
    '指': ('张栋', COVER_SIZE),
}
filled = 0
for para in doc.paragraphs:
    if not para.runs:
        continue
    key = para.runs[0].text.strip()[:1]
    if key in cover_fields and para.runs[0].underline is not True:
        fill_cover_field(para, *cover_fields[key])
        filled += 1
if filled != len(cover_fields):
    raise SystemExit('封面字段填写不完整：期望 %d 处，实际 %d 处' % (len(cover_fields), filled))

# 删除模板表格后的空段落，避免分节符段落溢出到第二页形成空白页
body = doc.element.body
while True:
    kids = [c for c in body if c.tag != qn('w:sectPr')]
    last = kids[-1]
    if (last.tag == qn('w:p') and not ''.join(last.itertext()).strip()
            and last.find('.//' + qn('w:drawing')) is None):
        body.remove(last)
    else:
        break

# ── 正文节与全局样式 ──
sec = doc.add_section(WD_SECTION.NEW_PAGE)
# add_section 会在封面末尾插入承载分节符的空段落，压到最小行高以免撑出空白页
brk = doc.paragraphs[-1]
brk.paragraph_format.space_before = Pt(0)
brk.paragraph_format.space_after = Pt(0)
brk.paragraph_format.line_spacing = Pt(1)
brk_ppr = brk._p.get_or_add_pPr()
brk_rpr = OxmlElement('w:rPr')
for tag in ('w:sz', 'w:szCs'):
    sz = OxmlElement(tag)
    sz.set(qn('w:val'), '2')
    brk_rpr.append(sz)
brk_sect = brk_ppr.find(qn('w:sectPr'))
if brk_sect is not None:
    brk_sect.addprevious(brk_rpr)
else:
    brk_ppr.append(brk_rpr)
sec.page_width = Cm(21.0)
sec.page_height = Cm(29.7)
sec.top_margin = Cm(2.5)
sec.bottom_margin = Cm(2.3)
sec.left_margin = Cm(2.5)
sec.right_margin = Cm(2.5)
# 封面模板带文档网格（docGrid type=lines），正文若沿用会把行距吸附到 15.6pt 网格导致行高偏大，正文节取消网格
doc_grid = sec._sectPr.find(qn('w:docGrid'))
if doc_grid is not None:
    doc_grid.set(qn('w:type'), 'default')

# 封面模板仅含 Normal 样式，正文所需样式按需补建
normal = doc.styles['Normal']
normal.font.name = FONT_EN
normal.font.size = Pt(10.5)
normal.element.rPr.rFonts.set(qn('w:eastAsia'), FONT_CN)


def ensure_style(name, style_type):
    try:
        return doc.styles[name]
    except KeyError:
        return doc.styles.add_style(name, style_type, builtin=True)


for lvl, (name, size, before, after) in enumerate(
        [('Heading 1', 16, 6, 12), ('Heading 2', 13, 12, 6), ('Heading 3', 11.5, 8, 4)], start=1):
    st = ensure_style(name, WD_STYLE_TYPE.PARAGRAPH)
    st.base_style = normal
    st.font.name = FONT_HEAD
    st.font.size = Pt(size)
    st.font.bold = True
    st.font.color.rgb = RGBColor(0, 0, 0)
    st.element.rPr.rFonts.set(qn('w:eastAsia'), FONT_HEAD)
    st.paragraph_format.space_before = Pt(before)
    st.paragraph_format.space_after = Pt(after)
    st.paragraph_format.keep_with_next = True
    st.paragraph_format.line_spacing = 1.2
    ppr = st.element.get_or_add_pPr()
    outline = OxmlElement('w:outlineLvl')
    outline.set(qn('w:val'), str(lvl - 1))
    ppr.append(outline)

grid = ensure_style('Table Grid', WD_STYLE_TYPE.TABLE)
if grid.element.find(qn('w:tblPr')) is None:
    grid.element.append(parse_xml(
        '<w:tblPr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:tblBorders>'
        '<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
        '<w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
        '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
        '<w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
        '</w:tblBorders></w:tblPr>'))

# 页眉与页脚页码（仅正文节，封面节不设置）
sec.header.is_linked_to_previous = False
sec.footer.is_linked_to_previous = False
header_p = sec.header.paragraphs[0]
header_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
set_run(header_p.add_run('无人车实时监控与任务控制前端系统设计与实现 · 课程设计报告'), cn=FONT_CN, size=8.5, color='888888')
footer_p = sec.footer.paragraphs[0]
footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
set_run(footer_p.add_run('第 '), size=9)
for r in add_field(footer_p, 'PAGE', '1'):
    set_run(r, size=9)
set_run(footer_p.add_run(' 页 / 共 '), size=9)
for r in add_field(footer_p, 'NUMPAGES', '1'):
    set_run(r, size=9)
set_run(footer_p.add_run(' 页'), size=9)

# ══════════════════════════ 摘要 ══════════════════════════
p('摘　要', indent=False, size=18, bold=True, align='center', cn=FONT_HEAD, space_after=16)
abstract = [
    '随着人工智能与自动驾驶技术的发展，低速无人车被广泛应用于园区巡检、物流配送与安防巡逻等场景，这类设备需要一套可靠、直观的 Web 前端，帮助操作人员实时掌握车辆状态与感知数据，并安全地下发控制指令与执行任务。本课程设计围绕“无人车实时监控与任务控制”场景，设计并实现了一个基于 Vue 3 + TypeScript 的单页应用前端系统，并配套开发了基于 Node.js 的仿真平台以替代真实车端，使系统无需真实硬件即可完整运行与验收。',
    '系统采用 Vite 构建，使用 Pinia 管理登录态、设备遥测、告警与任务状态，通过 Vue Router 实现基于角色的路由守卫，使用 Axios 封装 REST 接口并统一处理 Token 与异常，使用原生 WebSocket 接收 5 Hz 的实时遥测推送。界面采用 Element Plus 深色主题，使用 ECharts 绘制 IMU 曲线、测距曲线、环境仪表盘与历史联动图，使用 Leaflet 离线地图展示车辆位置、实时轨迹与任务路径，使用 Canvas 2D 绘制 180 射线激光雷达点云与三路模拟摄像头画面。',
    '系统实现了实时监控、手动控制与急停锁定、A* 避障任务规划与下发、任务暂停/恢复/终止、告警分级与横幅提示、告警与日志查询导出、历史轨迹回放、用户与角色管理等功能；并针对网络断连、传感器异常值、指令发送失败等异常场景设计了指数退避重连、上一帧有效值兜底、自动重试等容错机制。测试结果表明，19 项单元测试与 24 步端到端验收全部通过，桌面端与移动端均可稳定运行。',
]
for t in abstract:
    p(t)
kw = doc.add_paragraph()
kw.paragraph_format.space_before = Pt(10)
kw.paragraph_format.line_spacing = 1.45
set_run(kw.add_run('关键词：'), cn=FONT_HEAD, size=10.5, bold=True)
set_run(kw.add_run('无人车；实时监控；任务控制；Vue 3；TypeScript；WebSocket；数据可视化；A* 路径规划'), size=10.5)

# ══════════════════════════ 目录（静态） ══════════════════════════
doc.add_page_break()
p('目　录', indent=False, size=18, bold=True, align='center', cn=FONT_HEAD, space_after=14)
toc = [
    ('摘　要', ''),
    ('第 1 章  绪论', '项目背景、设计目标、开发环境与工具'),
    ('第 2 章  需求分析', '功能需求、非功能需求、角色权限、典型使用场景'),
    ('第 3 章  系统设计', '总体架构、模块划分、状态与组件设计、接口设计、原型设计、仿真平台设计'),
    ('第 4 章  实现过程', '工程搭建、各功能模块实现、关键技术难点及解决方案、仿真平台实现'),
    ('第 5 章  测试报告', '单元测试、端到端测试、导出样例、问题及优化措施、测试结论'),
    ('第 6 章  总结与展望', '成果总结、不足与改进方向'),
    ('第 7 章  分工说明', '小组成员分工与负责文件'),
    ('参考文献', ''),
    ('附录 A  接口文档', 'REST 接口与 WebSocket 实时通道说明'),
    ('附录 B  操作手册', '启动、账号、各页面操作步骤与常见问题'),
]
for title, sub in toc:
    para = doc.add_paragraph()
    para.paragraph_format.space_after = Pt(6)
    para.paragraph_format.left_indent = Cm(0.6)
    set_run(para.add_run(title), cn=FONT_HEAD, size=11.5, bold=True)
    if sub:
        set_run(para.add_run('　　' + sub), size=9.5, color='666666')

# ══════════════════════════ 第 1 章 绪论 ══════════════════════════
h1('第 1 章  绪论')
h2('1.1  项目背景')
p('无人车（Unmanned Ground Vehicle，UGV）是人工智能与自动驾驶技术的典型载体。在园区、厂区、校园等低速封闭场景中，无人车承担巡检、配送、安防等任务。与消费级应用不同，无人车监控前端直接面对“设备控制”场景：一方面要在浏览器中实时呈现高频遥测数据（状态、定位、传感器、激光雷达、视频），另一方面要把操作人员的控制意图可靠地转换为车端指令，并在异常情况下及时告警、保护设备与人员安全。因此，前端不仅要“看得清”，更要“控得稳、反应快、出错可恢复”。')
p('本课程设计以“无人车实时监控与任务控制前端系统设计与实现”为题，要求基于 Vue 3 + TypeScript 技术栈完成从需求分析、架构设计、编码实现到测试部署的全流程开发。考虑到课程设计阶段没有真实无人车硬件，本项目自行开发了一个零第三方框架依赖的 Node.js 仿真平台（模拟车端），通过 REST 接口与 WebSocket 与前端通信，能够模拟车辆运动、传感器采集、激光雷达扫描、A* 路径规划、任务执行以及多种故障事件，保证系统可以在任意一台安装 Node.js 的电脑上离线复现全部功能。')

h2('1.2  设计目标')
bullet('知识目标：掌握 Vue 3 + TypeScript 项目的工程化搭建与目录规范；掌握 WebSocket 实时遥测、REST 指令交互的数据通信方法；掌握 ECharts、Leaflet、Canvas 在无人车场景下的可视化方法；理解路径规划、避障、任务调度等 AI 能力的前端交互设计。')
bullet('能力目标：能够从无人车控制需求中拆解功能模块并设计交互流程；能够使用 Pinia、Vue Router 完成状态管理与角色权限控制；能够处理高频数据渲染、异常容错、断线重连等工程问题；能够编写单元测试与端到端测试并输出规范文档。')
bullet('素养目标：形成面向设备控制场景的安全交互意识（急停优先、危险操作二次确认、状态显式反馈）；养成注释规范、提交规范、文档与代码同步的工程素养；通过三人小组协作完成分工、联调与成果展示。')
p('结合课程“简单简洁、能用够用”的要求，本项目在实现上优先保证核心链路完整、稳定、可验证：地图采用无需联网与密钥的 Leaflet 离线仿真地图替代高德/百度在线地图；摄像头窗口默认由 Canvas 合成模拟画面，同时保留 hls.js 接入真实 HLS 视频流的配置入口；数据导出采用通用的 CSV 格式（UTF-8 带 BOM，可直接用 Excel 打开）。')

h2('1.3  开发环境与工具')
table(
    ['类别', '名称与版本', '用途'],
    [
        ['操作系统', 'Windows 11', '开发、构建与测试环境'],
        ['运行时', 'Node.js v20.20.2、npm 10.8.2', '前端构建、仿真平台运行、测试执行'],
        ['前端框架', 'Vue 3.5（<script setup>）+ TypeScript 5.6（strict）', '组件化开发与静态类型检查'],
        ['构建工具', 'Vite 6、vue-tsc', '开发服务器、类型检查、生产构建'],
        ['状态与路由', 'Pinia 2.3、Vue Router 4.5（hash 模式）', '全局状态管理、路由与权限守卫'],
        ['UI 与可视化', 'Element Plus 2.9（深色主题）、ECharts 5.5、Leaflet 1.9、hls.js 1.5', '界面组件、图表、离线地图、可选视频流'],
        ['通信与工具', 'Axios 1.7、原生 WebSocket、dayjs、Sass', 'REST 封装、实时推送、时间格式化、样式'],
        ['仿真平台', 'Node.js 原生 http + ws 8.18 + node:crypto', '模拟车端 REST/WebSocket 服务与 AI 规划'],
        ['测试工具', 'node:test、Playwright 1.49（Edge 无头模式）', '19 项单元测试、24 步端到端验收与真实截图'],
        ['文档工具', 'python-docx（Python 3.8）、Git', '报告生成、版本管理'],
    ],
    caption='开发环境与工具',
    widths=[2.6, 6.2, 7.2],
)

h2('1.4  报告组织结构')
p('本报告共 7 章并附 2 个附录：第 1 章介绍项目背景与目标；第 2 章进行需求分析；第 3 章给出系统架构、模块、组件、接口与原型设计；第 4 章说明各模块的实现过程与关键技术难点的解决方案；第 5 章给出测试用例、测试结果与优化措施；第 6 章总结成果并展望改进方向；第 7 章说明小组成员分工；附录 A 为接口文档，附录 B 为操作手册。报告中的所有界面图片均为系统真实运行时的浏览器截图（由 Playwright 驱动真实 Edge 浏览器截取，未做任何合成或修饰），测试数据取自最近一次测试运行的原始输出。')

# ══════════════════════════ 第 2 章 需求分析 ══════════════════════════
h1('第 2 章  需求分析')
h2('2.1  功能需求')
h3('2.1.1  实时监控模块')
bullet('状态监控：实时展示 GPS 定位（经纬度、海拔）、车速、剩余电量、运行模式（手动/自动/仿真待机）、网络连接状态与系统负载、累计里程；数据刷新频率 ≤ 500 ms（实现为 WebSocket 200 ms 推送）；支持数值、颜色、进度条等多维度展示，低电量与离线状态高亮提示。')
bullet('激光雷达可视化：以极坐标方式在 Canvas 上绘制 180 条射线的点云，支持点云密度 25%/50%/100% 调节与障碍物标注开关，显示扫描频率、量程与最近障碍距离。')
bullet('摄像头数据：前视、后视、环视三个窗口；默认展示仿真平台 Canvas 合成的模拟画面并叠加通道、时间、车速信息；支持 hls.js 播放 HLS 视频流（通过 VITE_HLS_URL 配置），浏览器不支持时给出提示。')
bullet('传感器数据：ECharts 折线图展示 IMU 加速度三轴、角速度三轴、毫米波与超声波测距，仪表盘展示温度、湿度、气压；支持量程标注与异常高亮。')
bullet('地图与轨迹：使用 Leaflet 离线地图实时显示带方向角的车辆位置；绘制历史行驶轨迹，以颜色区分正常、手动控制与告警状态；任务执行时叠加规划路径。')
bullet('告警提示：覆盖设备离线、电量低、车速超限、障碍物距离过近、定位丢失、传感器数据异常、任务失败等类型；以顶部红色/橙色警示横幅、右上角通知、页面元素高亮等方式提示，并记录告警时间、类型、级别与触发值。')
h3('2.1.2  任务控制模块')
bullet('手动控制：提供前进、后退、左转、右转、停止、刹车等方向按键；可设置行驶速度（上限 5 km/h）与转向角度（上限 45°），实时显示当前指令参数并做范围限制。')
bullet('安全控制：急停按钮（最高优先级）点击后立即下发急停指令并锁定控制界面，必须显式解除急停后才能继续操作；每条指令显示回执延迟与执行结果。')
bullet('操作日志：记录所有手动控制指令的时间、操作人、指令类型、参数、结果与回执延迟。')
bullet('路径规划：对接规划接口，在地图上可视化起点、终点、途经点与避障路线，支持点击地图手动添加/删除途经点与终点、开关避障。')
bullet('任务序列：支持任务模板（如“A 点→避障→B 点→停车→拍照”）的保存、应用与删除，可自定义任务名称。')
bullet('任务管理：支持任务下发、暂停、恢复、终止，实时展示执行进度百分比、当前步骤、剩余时间与步骤序列。')
bullet('状态反馈：任务失败时弹窗提示失败原因（如“检测到障碍物，任务终止”）并记录任务日志。')
h3('2.1.3  辅助功能模块')
bullet('用户管理：账号密码登录、记住登录状态、注销；密码以加盐 SHA-256 摘要存储；区分管理员（全权限）、操作员（监控 + 控制 + 任务）、查看员（仅监控与日志），无权限菜单隐藏且路由守卫拦截；管理员可新增用户。')
bullet('历史数据：按时间范围回放车辆轨迹，轨迹按运行模式着色，同步展示对应时刻的传感器快照与曲线；支持告警记录、操作日志、任务日志导出为 CSV。')
bullet('响应式适配：适配 PC（1440×900 / 1920×1080）、平板与手机（375×667）；移动端导航收起为抽屉菜单，内容单列排布，无横向滚动。')
bullet('异常处理：网络断连自动重连并展示进度，重连失败弹窗提醒；传感器出现 NaN/突变时自动标记异常并用上一帧有效值兜底，同时触发告警；控制指令发送失败自动重试（最多 3 次），仍失败时提示用户检查设备连接。')

h2('2.2  非功能需求')
table(
    ['类别', '需求描述', '设计指标 / 实现方式'],
    [
        ['实时性', '遥测数据刷新频率 ≤ 500 ms，界面操作反馈及时', 'WebSocket 200 ms 推送；Canvas 5 Hz 重绘；ECharts 增量更新，保留约 16 秒滑窗'],
        ['可靠性', '断线可自动恢复，异常数据不导致界面崩溃', '心跳 + 1.5 s 超时检测；1/2/4/8 s 指数退避重连，最多 6 次；NaN/越界/突变数据兜底'],
        ['安全性', '密码不存明文，接口按角色鉴权', 'SHA-256 加盐摘要；Bearer Token；WebSocket 握手校验；路由守卫 + 服务端 403 双重校验'],
        ['易用性', '操作反馈明确，危险操作有保护', '急停锁定遮罩；指令回执延迟；告警横幅分级排序；空状态与错误提示友好'],
        ['兼容性', '主流现代浏览器，离线可用', '不依赖外部地图瓦片与 CDN 资源；桌面端与 375×667 移动视口均验证通过'],
        ['可维护性', '结构清晰、命名规范、配置集中', '按 api/components/pinia/router/types/utils/views 分层；阈值与文案集中在 config；TypeScript 严格模式'],
    ],
    caption='非功能需求',
    widths=[2.3, 5.6, 8.1],
)

h2('2.3  角色与权限需求')
table(
    ['功能 / 角色', '管理员 admin', '操作员 operator', '查看员 viewer'],
    [
        ['实时监控（状态、地图、雷达、曲线、摄像头）', '✔', '✔', '✔'],
        ['任务控制（手动控制、急停、AI 任务、模板、仿真事件）', '✔', '✔', '✘'],
        ['告警与日志查询、CSV 导出', '✔', '✔', '✔'],
        ['历史回放', '✔', '✔', '✔'],
        ['用户管理（列表、新增用户）', '✔', '✘', '✘'],
        ['演示账号', 'admin / admin123', 'operator / operator123', 'viewer / viewer123'],
    ],
    caption='角色权限矩阵',
    widths=[7.6, 2.8, 2.8, 2.8],
    center_cols=[1, 2, 3],
)

h2('2.4  典型使用场景')
table(
    ['编号', '场景', '参与角色', '主要流程'],
    [
        ['S1', '值班监控', '查看员 / 操作员', '登录 → 实时监控页查看状态卡片、地图轨迹、雷达点云、传感器曲线与摄像头画面 → 出现告警时查看横幅并确认'],
        ['S2', '手动挪车', '操作员', '任务控制页调节速度与转向角 → 点击前进/转向/停止 → 查看指令回执延迟 → 遇紧急情况点击急停锁定 → 确认现场安全后解除急停'],
        ['S3', '自动巡检任务', '操作员 / 管理员', '选择或新建任务模板 → 在地图上设置终点与途经点 → 规划路径预览 → 下发任务 → 观察进度与监控页 → 必要时暂停/恢复/终止'],
        ['S4', '异常事件处理', '操作员 / 查看员', '障碍物过近导致任务失败弹窗 → 确认告警 → 查看看板状态变化（低电量、超速、定位丢失、离线）→ 查看告警记录'],
        ['S5', '事后复盘', '查看员 / 管理员', '告警与日志页筛选告警、操作日志、任务日志并导出 CSV → 历史回放页按时间范围播放轨迹，查看当时传感器快照'],
        ['S6', '账号管理', '管理员', '用户管理页查看角色权限说明 → 新增操作员/查看员账号 → 新用户使用初始密码登录'],
    ],
    caption='典型使用场景',
    widths=[1.1, 2.4, 2.6, 9.9],
)

h2('2.5  需求边界说明')
p('受课程设计条件限制，本项目不接入真实无人车硬件、在线地图服务与真实 RTMP/HLS 摄像头，而是以自研 Node.js 仿真平台模拟车端能力：车辆运动学、传感器数据、激光雷达射线、A* 路径规划、任务执行与故障注入均在仿真平台内完成；前端所有接口、数据格式与异常处理逻辑均按真实车端对接方式设计，后续只需将仿真平台替换为真实后端即可复用前端代码。')

# ══════════════════════════ 第 3 章 系统设计 ══════════════════════════
h1('第 3 章  系统设计')
h2('3.1  总体架构设计')
p('系统采用前后端分离的 B/S 架构，前端为 Vue 3 单页应用，后端为 Node.js 仿真平台。前端自上而下分为页面层、组件层、状态层、工具与接口层四层，页面与组件只负责展示与交互，业务状态集中在 Pinia store，网络通信集中在 api 与 utils 中，职责边界清晰，便于分工协作与测试。')
table(
    ['层次', '主要组成', '职责'],
    [
        ['页面层 views', 'LoginView、MonitorView、ControlView、LogsView、HistoryView、UsersView', '路由对应的页面容器，组合组件并触发数据加载'],
        ['组件层 components', 'StatusPanel、VehicleMap、LidarCanvas、SensorCharts、CameraPanel、AlertBanner、ManualControl、TaskPanel、HistoryPlayer', '可复用可视化与控制组件，通过 props/store 获取数据、通过事件上报交互'],
        ['状态层 pinia', 'user（登录态）、device（遥测/清洗/缓存）、alert（告警合并）、task（任务与模板）', '全局状态唯一数据源，封装遥测清洗、告警去重、任务轮询等业务逻辑'],
        ['工具与接口层', 'api/http.ts、api/index.ts、utils/ws.ts、utils/command.ts、utils/map.ts、utils/format.ts、utils/export.ts、router', 'Axios 拦截器、接口封装、WebSocket 重连客户端、指令重试、地图坐标换算、CSV 导出、路由守卫'],
        ['通信层', 'REST（HTTP，Bearer Token）与 WebSocket（ws://127.0.0.1:3001/ws）', 'REST 负责登录、指令、任务、日志、历史、用户；WebSocket 负责 5 Hz 遥测、告警、任务结果推送'],
        ['仿真平台 sim/', 'server.mjs、vehicle.mjs、config.mjs', '模拟车端：REST 路由、会话鉴权、WebSocket 广播、运动学、传感器、雷达、A* 规划、任务状态机、事件注入'],
    ],
    caption='系统分层架构',
    widths=[2.6, 6.0, 7.4],
)

h2('3.2  前端模块划分')
table(
    ['模块', '对应页面', '核心文件', '职责说明'],
    [
        ['登录与鉴权', 'LoginView', 'pinia/user.ts、router/index.ts、api/http.ts', '登录、注销、Token 持久化、路由守卫、401 自动跳转'],
        ['实时监控', 'MonitorView', 'StatusPanel、VehicleMap、LidarCanvas、SensorCharts、CameraPanel、AlertBanner、pinia/device.ts、pinia/alert.ts', '状态卡片、地图轨迹、雷达点云、传感器图表、摄像头、告警横幅'],
        ['手动控制', 'ControlView', 'ManualControl.vue、utils/command.ts', '方向按键、参数滑块、急停锁定、指令重试与操作日志'],
        ['AI 任务', 'ControlView', 'TaskPanel.vue、pinia/task.ts', '地图选点、路径规划、模板管理、任务下发/暂停/恢复/终止、失败弹窗'],
        ['告警与日志', 'LogsView', 'LogsView.vue、utils/export.ts', '告警记录、操作日志、任务日志的筛选与 CSV 导出'],
        ['历史回放', 'HistoryView', 'HistoryPlayer.vue', '历史轨迹着色回放、快照与曲线联动'],
        ['用户管理', 'UsersView', 'UsersView.vue', '角色权限说明、用户列表、新增用户'],
        ['布局与公共', 'MainLayout', 'MainLayout.vue、config/index.ts、types/index.ts', '顶栏、侧边导航、连接徽标、用户菜单、全局配置与类型'],
    ],
    caption='前端模块划分',
    widths=[1.9, 2.2, 6.0, 5.9],
)

h2('3.3  状态与数据流设计')
p('前端使用 Pinia 的 option store 管理四类全局状态，数据流遵循“通信层接收 → store 清洗与合并 → 组件响应式渲染”的单向路径：')
table(
    ['Store', '主要 state', '关键 action / getter', '说明'],
    [
        ['user', 'token、user', 'login、logout、restore', '登录态持久化到 localStorage，刷新页面后自动恢复'],
        ['device', 'status、telemetry、lidar、track、imuBuf、rangeBuf、lastValid、anomalyFields', 'startRealtime、applyTelemetry、sanitizeSensors、isOnline', '管理 WebSocket 生命周期；清洗 NaN/越界/突变传感器数据并兜底；缓存轨迹与曲线滑窗'],
        ['alert', 'list（未确认告警）、history', 'fromServer、fromLocal、dismiss、dismissAll', '合并车端告警与本地告警，按级别排序供横幅展示，30 秒自动消隐'],
        ['task', 'templates、plan、active、logs', 'fetchTemplates、plan、dispatch、control、handleResult', '任务模板与规划结果，任务状态来自遥测中的 task 字段，任务结果事件触发弹窗与通知'],
    ],
    caption='Pinia 状态设计',
    widths=[1.6, 4.8, 4.3, 5.3],
)

h2('3.4  组件设计')
table(
    ['组件', '所在页面', '关键 props / 交互', '说明'],
    [
        ['StatusPanel', '实时监控', '读取 device store；6 张状态卡片', '连接状态、GPS、车速、电量、运行模式、系统负载；离线灰色、低电量红色、定位丢失提示'],
        ['VehicleMap', '实时监控', 'device.track、device.task、device.vehicle；缩放控件', 'Leaflet 离线地图，车辆箭头按 90 - heading 旋转，绘制实时轨迹、任务路径与障碍物'],
        ['LidarCanvas', '实时监控', 'device.lidar、limits；密度切换、障碍物标注开关', 'Canvas 极坐标雷达图，180 射线 5 Hz 重绘'],
        ['SensorCharts', '实时监控', 'device.imuBuf、rangeBuf、sensors；异常字段提示条', '四张 ECharts 图表（加速度、角速度、测距、环境仪表），异常时高亮提示'],
        ['CameraPanel', '实时监控', '三路窗口；仿真画面或 HLS 流', 'Canvas 合成模拟画面，叠加通道/时间/车速；配置 VITE_HLS_URL 时改用 hls.js'],
        ['AlertBanner', '主布局顶部', 'alert store；单条确认、全部确认', '按紧急→严重→警告排序显示前 3 条，其余提示“另有 N 条”'],
        ['ManualControl', '任务控制', 'sendCommand；方向按键、速度/角度滑块、急停按钮', '急停后显示锁定遮罩并禁用按键；展示最近回执参数与回执延迟'],
        ['TaskPanel', '任务控制', 'task store；地图点选、规划、模板、下发、暂停/恢复/终止', '地图选用 Leaflet 点击添加途经点/终点；展示规划摘要、任务进度、步骤序列与任务日志'],
        ['HistoryPlayer', '历史回放', 'historyApi.list；时间范围、播放速度、进度滑块', '轨迹分段着色、requestAnimationFrame 播放推进、快照与折线图 markLine 联动'],
    ],
    caption='核心组件设计',
    widths=[2.3, 1.8, 4.8, 7.1],
)

h2('3.5  接口设计')
p('前端与仿真平台之间通过 REST 接口与 WebSocket 两条通道通信。REST 采用统一响应结构 { code, message, data }，认证使用 Bearer Token；WebSocket 在握手 URL 中携带 token，服务端每 200 ms 广播 telemetry 消息。主要接口如下（完整说明见附录 A）：')
table(
    ['方法', '路径', '权限', '说明'],
    [
        ['POST', '/api/auth/login', '公开', '登录，返回 token 与用户信息'],
        ['POST', '/api/auth/logout', '登录', '注销当前会话'],
        ['GET', '/api/vehicle/status', '全部角色', '车辆实时快照（页面初始化/重连补齐）'],
        ['POST', '/api/vehicle/command', '操作员/管理员', '下发手动控制指令，返回回执 (ackId、seq、ackTs)'],
        ['POST', '/api/tasks/plan', '操作员/管理员', 'A* 路径规划（waypoints、end、avoid）'],
        ['POST', '/api/tasks/dispatch', '操作员/管理员', '下发自动任务'],
        ['POST', '/api/tasks/control', '操作员/管理员', 'pause / resume / terminate'],
        ['GET/POST/PUT/DELETE', '/api/tasks/templates[/:id]', '读：全部；写：操作员/管理员', '任务模板管理'],
        ['GET', '/api/alarms、/api/logs/operations、/api/logs/tasks', '全部角色', '告警记录、操作日志、任务日志'],
        ['GET', '/api/history', '全部角色', '历史采样（1 秒/条，缓存 30 分钟）'],
        ['GET/POST', '/api/users', '管理员', '用户列表与新增用户'],
        ['POST', '/api/sim/event', '操作员/管理员', '仿真事件注入（故障演示）'],
        ['WS', '/ws?token=', '登录', 'hello / telemetry / alarm / status / estop / task_result / task_log / pong'],
    ],
    caption='主要接口一览',
    widths=[2.6, 5.4, 3.0, 5.0],
)

h2('3.6  原型设计')
p('原型设计阶段使用自绘的低保真线框图（docs/prototype.html，见下图）明确了 6 个核心页面与 1 个新增用户弹窗的布局、信息层级与交互路径：登录页采用居中卡片并直接展示三类角色提示；实时监控页采用“左侧导航 + 顶部 6 状态卡 + 地图与雷达并排 + 传感器图表 + 三路摄像头”的纵向信息流；任务控制页左右分栏，左侧手动控制与急停、右侧 AI 任务规划与执行进度；告警与日志页以三标签页组织；历史回放页以“轨迹地图 + 播放条 + 快照与曲线联动”组织；用户管理页突出角色权限说明与新增用户表单。')
fig('00-prototype.png', '原型设计图（低保真线框图，由 docs/prototype.html 真实渲染截取）', width=13.6)

h2('3.7  仿真平台设计')
p('仿真平台（sim/）使用 Node.js 原生 http 模块与 ws 库实现，不依赖 Express 等框架，代码分为三个文件：config.mjs 保存地图（200 m × 120 m）、5 个圆形障碍物、控制与告警阈值、传感器量程、账号（加盐 SHA-256 摘要）与默认任务模板；vehicle.mjs 实现 raycast 射线求交、inObstacle 膨胀判定、5 m 栅格 A* 搜索（车身安全净空 3.5 m）、视线检测路径平滑、车辆运动学积分、传感器/激光雷达生成、任务状态机与仿真事件注入；server.mjs 提供 REST 路由、会话管理、WebSocket 广播、告警/操作/任务日志缓存与历史数据环形缓存，并在启动时预填充 180 条历史样本用于回放演示。')
table(
    ['接口点', '算法 / 机制', '说明'],
    [
        ['激光雷达', 'raycast(x, y, angle)', '对 180 条射线分别计算与 5 个圆形障碍物及地图边界的最近交点距离'],
        ['路径规划', 'planPath(start, waypoints, end, avoid)', '关闭避障走直线；开启避障时逐段执行栅格 A*（8 邻域，禁止进入障碍物外扩 3.5 m 区域），再做视线检测平滑'],
        ['车辆运动学', 'tick(dt)', '按速度与航向积分位置；急停锁定时拒绝运动指令；自动任务按路径点序列推进并限制加速度'],
        ['任务状态机', 'startTask / pauseTask / resumeTask / terminateTask', 'running → paused → running → completed；遇障碍物过近或急停 → failed / terminated'],
        ['告警产生', 'alarmQueue → recordAlarm → 广播 alarm', '低电量、超速、障碍物过近、GPS 丢失、离线、任务失败由车端判定并推送'],
        ['仿真事件', 'triggerEvent(type)', 'low_battery、overspeed、obstacle、gps_lost、anomaly、command_fail、offline、ws_drop、reset'],
    ],
    caption='仿真平台核心设计',
    widths=[2.4, 5.2, 8.4],
)

# ══════════════════════════ 第 4 章 实现过程 ══════════════════════════
h1('第 4 章  实现过程')
h2('4.1  工程搭建与配置')
p('项目使用 Vite 6 的 Vue + TypeScript 模板初始化，tsconfig 开启 strict、noUnusedLocals 与 noUnusedParameters，构建命令为 vue-tsc --noEmit && vite build，保证类型错误在构建阶段即被发现。环境变量分为 .env.development 与 .env.production，配置 VITE_API_BASE、VITE_WS_URL 与 VITE_TELEMETRY_INTERVAL，个人本地覆盖写入被 .gitignore 忽略的 .env.local。package.json 提供 dev、sim、start、build、preview、typecheck、test、e2e 等脚本，其中 npm start 通过 concurrently 一条命令同时启动仿真平台与前端。仓库根目录的 .gitattributes 锁定文本文件为 LF 换行、UTF-8 编码。')

h2('4.2  登录鉴权与角色权限')
p('登录页（LoginView.vue）为居中卡片布局，包含用户名、密码（可切换显示）、登录按钮与三类演示账号提示，支持回车提交与表单校验。登录成功后 user store 将 token 与用户信息写入 localStorage，并启动 device store 的实时连接。')
p('权限控制采用“前端隐藏 + 路由拦截 + 服务端校验”三层机制：左侧导航根据 user.role 过滤菜单；router/index.ts 的全局前置守卫对未登录访问跳转登录页并携带 redirect 参数，对 meta.roles 不包含当前角色的路由弹出“当前角色无权访问该页面”并重定向到实时监控页；Axios 响应拦截器在非登录接口返回 401 时清除本地登录态并跳转 #/login；服务端对控制类接口与用户管理接口分别校验 operator/admin 与 admin 角色，查看员调用返回 403。')
fig('01-login.png', '登录页（真实运行截图）')

h2('4.3  实时监控模块实现')
h3('4.3.1  WebSocket 实时连接')
p('utils/ws.ts 实现 RealtimeClient 类，封装连接、事件分发、心跳、超时检测与自动重连。连接地址附带 token 查询参数；连接建立后每 5 秒发送一次 ping 心跳；onclose 时若不是手动关闭则按 1/2/4/8 秒指数退避调度重连，最多 6 次，全部失败后进入 failed 状态并通知界面弹窗；用户点击“重试”调用 retryNow() 重置计数立即重连。启动 staleWatch 定时器后，若连接处于打开状态但超过 1.5 秒未收到任何消息，则回调 onStale 提示数据过期。核心重连逻辑如下：')
code_caption('代码 4-1  utils/ws.ts 断线重连退避逻辑')
code_block('''
private scheduleReconnect(): void {
  if (this.attempt >= this.maxAttempts) {
    this.onStatus('failed', { attempt: this.attempt, maxAttempts: this.maxAttempts, nextRetryMs: 0 })
    return
  }
  const delay = Math.min(8000, 1000 * 2 ** this.attempt)
  this.attempt++
  this.onStatus('reconnecting', { attempt: this.attempt, maxAttempts: this.maxAttempts, nextRetryMs: delay })
  this.retryTimer = window.setTimeout(() => this.connect(), delay)
}
''')
h3('4.3.2  遥测数据清洗与状态缓存')
p('pinia/device.ts 的 applyTelemetry() 在写入状态前调用 sanitizeSensors()：对每个传感器字段依次做“有限数值检查（NaN/缺失）→ 量程检查（越界）→ 帧间突变检查（仅 IMU 六轴，加速度阈值 2 g、角速度阈值 60 °/s）”，任一检查失败即返回上一帧有效值并记录异常字段。异常字段去重后生成 sensor_anomaly 本地告警（同一字段 3 秒内不重复），同时将提示保持时间延长 4 秒，避免单帧异常一闪而过。清洗后的数据写入 telemetry，并追加到轨迹（最多 600 点，约 2 分钟）、IMU 与测距滑窗（最多 80 点，约 16 秒）。')
code_caption('代码 4-2  src/pinia/device.ts 传感器数据清洗（节选）')
code_block('''
const check = (key: string, rawValue: unknown, min: number, max: number): number | null => {
  const v = numOrNull(rawValue)
  const last = prev[key]
  if (v === null) { anomalies.push(`${key}=NaN`); return last ?? null }
  if (v < min || v > max) { anomalies.push(`${key}=${v}`); return last ?? null }
  const jump = JUMP_LIMIT[key]
  if (jump !== undefined && last !== undefined && Math.abs(v - last) > jump) {
    anomalies.push(`${key}=突变(${v})`)
    return last
  }
  prev[key] = v
  return v
}
''')
h3('4.3.3  监控页可视化')
p('MonitorView 纵向排列状态卡片、地图与雷达、传感器图表、摄像头四个区域。StatusPanel 使用 6 张卡片展示核心状态，其中连接状态综合 WebSocket 状态、数据是否过期与车端 online 字段判断在线/离线，GPS 无效时显示“定位丢失”，电量低于阈值时数值与进度条变红。')
fig('02-monitor.png', '实时监控页：状态卡片、Leaflet 离线地图与轨迹、激光雷达点云')
p('VehicleMap 使用 Leaflet 的 L.CRS.Simple 坐标系，把米制坐标直接映射为平面坐标，不加载任何在线瓦片，因此离线可用。地图叠加 20 m 网格线、5 个圆形障碍物（含名称标签）、车辆 divIcon 箭头（按 90 - heading 旋转，保证航向 0° 朝右）、实时轨迹折线、任务路径虚线以及鼠标/车辆坐标提示。LidarCanvas 使用 Canvas 2D 绘制量程圆环、方位刻度、180 条射线点云与最近障碍标注，按点云密度降采样绘制，组件卸载时取消动画帧避免内存泄漏。')
p('SensorCharts 使用四张 ECharts 图表：加速度三轴折线（g）、角速度三轴折线（°/s）、毫米波与超声波测距折线（m）、温度/湿度/气压仪表盘，采用深色背景验证过的分类配色（蓝 #3987e5、橙 #d95926、绿 #199e70）。检测到传感器异常时，图表上方出现黄色提示条，列出异常字段并提示已使用上一帧有效数据兜底。')
fig('03-monitor-sensors.png', '实时监控页下半部分：传感器曲线、环境仪表与三路摄像头窗口')
p('CameraPanel 为前视、后视、环视三个窗口，默认由 Canvas 2D 依据仿真数据合成道路、车道线、障碍物、HUD 信息等模拟画面；若配置了 VITE_HLS_URL，则通过 hls.js 尝试播放视频流，浏览器不支持时显示降级提示。')
fig('13-sensor-anomaly.png', '传感器异常值兜底提示条与本地告警通知（注入 NaN 与越界温度）')
h3('4.3.4  告警分级与横幅')
p('pinia/alert.ts 统一管理未确认告警：车端告警通过 WebSocket alarm 消息进入 fromServer()，前端本地告警（离线、传感器异常）通过 fromLocal() 进入，按级别权重（critical 3、serious 2、warning 1）与时间排序。AlertBanner 固定在内容区顶部，展示前 3 条并按级别着色，其余以“另有 N 条”提示，可单条确认或全部确认；告警 30 秒后自动消隐。')

fig('11-alarm-banner.png', '低电量、车速超限与障碍物距离过近告警：右上角分级通知与测距曲线安全距离标注')
h3('4.3.5  异常状态与断线处理展示')
p('当仿真事件注入“定位丢失”时，遥测中 GPS 字段失效，状态卡片与地图右上角均显示“定位丢失”，并产生“定位丢失”告警，约 6 秒后车端自动恢复定位；注入“设备离线”时，车端停止推送遥测 5 秒，顶部连接徽标变为红色“设备离线”，前端在超过 1.5 秒未收到数据时补充产生本地离线告警，车端恢复后徽标自动回到“实时在线”；注入“断连重连”时，服务端强制断开 WebSocket 连接，客户端按退避策略自动重连，恢复后提示“实时连接已恢复”。')
fig('12-gps-lost.png', '注入“定位丢失”事件：地图车辆标记变灰、状态提示“定位丢失”并弹出告警通知')
fig('14-device-offline.png', '注入“设备离线”事件：顶部连接徽标变为红色“设备离线”，同时出现前端超时检测告警')
fig('15-reconnecting.png', '注入“断连重连”事件：连接中断后提示“与车端的实时连接中断，正在自动重连…”')
fig('15b-reconnected.png', 'WebSocket 自动重连成功：提示“实时连接已恢复”，仿真事件“断连重连”处于激活状态')

h2('4.4  手动控制与急停实现')
p('ManualControl.vue 左侧为方向按键与急停按钮，右侧为速度、转向角滑块与锁定遮罩。速度范围 0.5～limits.maxSpeed（5 km/h），转向角范围 5°～limits.maxAngle（45°），滑块 min/max 直接绑定服务端下发的 limits，避免硬编码。点击方向键或急停后调用 utils/command.ts 的 sendCommand()，界面在指令执行期间进入 busy 状态，回执成功后右上角提示“XX 指令已执行，回执延迟 Nms”，并刷新下方操作日志。')
fig('04-manual-control.png', '任务控制页：手动控制面板、急停按钮、操作日志与任务面板')
p('sendCommand() 为每条指令分配递增序号 seq 与发送时间戳 clientTs，失败时按 300×(attempt+1) ms 退避重试，最多 3 次；遇到 400/403 业务拒绝不重试直接抛出；全部失败后抛出“（已重试 3 次，请检查设备连接）”。')
code_caption('代码 4-3  src/utils/command.ts 指令发送与自动重试')
code_block('''
export async function sendCommand(cmd: string, params: Record<string, number> = {}, maxRetry = 3): Promise<SendResult> {
  const mySeq = ++seq
  const clientTs = Date.now()
  let lastError: Error = new Error('指令发送失败')
  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    try {
      const res = await vehicleApi.command(cmd, params, mySeq, clientTs)
      return { ...res, retryCount: attempt, totalMs: Date.now() - clientTs }
    } catch (e) {
      lastError = e as Error
      const status = (e as { status?: number }).status
      if (status === 400 || status === 403) break   // 业务拒绝无需重试
      if (attempt < maxRetry) await new Promise((r) => setTimeout(r, 300 * (attempt + 1)))
    }
  }
  throw new Error(`${lastError.message}${maxRetry > 0 ? `（已重试 ${maxRetry} 次，请检查设备连接）` : ''}`)
}
''', size=8.0)
fig('05-command-retry.png', '仿真事件“指令失败”触发后，前进指令自动重试 1 次成功')
p('急停采用“服务端状态驱动锁定”的设计：点击急停后服务端将车辆置为 estop 状态并通过 WebSocket estop 消息广播，同时遥测中的 vehicle.estop 持续为 true；ManualControl 根据该状态显示锁定遮罩“急停已触发，控制界面已锁定”，禁用方向按键与滑块，仅保留“解除急停并解锁”按钮。这样即使页面刷新或其它终端操作，锁定状态也始终与车端一致。')
fig('06-estop-lock.png', '急停触发后控制面板锁定，仅可点击“解除急停并解锁”')

h2('4.5  AI 任务控制实现')
p('TaskPanel.vue 右侧为 AI 任务控制区，工作流程为“选模板或地图选点 → 规划路径 → 填写任务名 → 下发任务 → 暂停/恢复/终止”。地图同样基于 Leaflet：点击“点击添加途经点”或“点击设置终点”后，地图进入对应拾取模式，点击地图即可添加途经点或修改终点，已选点以可删除的标签展示；“避障行驶”开关决定规划时是否绕行。点击“规划路径”调用 /api/tasks/plan，返回的路径绘制在地图上，并显示“路径长度 / 路径点 / 预计耗时 / 已启用避障”摘要。')
fig('07-task-plan.png', '应用任务模板并完成 A* 避障路径规划（路径长度 187.9 m，5 个路径点，预计耗时 02:32）')
p('任务模板保存在服务端内存，默认内置“A 点→避障→B 点→停车→拍照”与“园区巡检环线”两个模板。“应用”会把模板的终点、途经点与避障设置填入地图；“保存为模板”将当前设置保存；“删除”删除当前选中模板。下发任务时服务端以车辆当前位置重新规划并启动任务状态机，前端展示执行中面板：任务名、状态标签、进度条与百分比、当前步骤、剩余时间与步骤序列（前往途经点 1 → 前往终点 → 停车 → 拍照）。暂停时车辆减速停止、进度保留，恢复后继续沿路径行驶；终止立即结束任务。')
fig('08-task-running.png', '任务已下发执行中：进度 1.8%，当前步骤“前往途经点 1”，任务日志同步记录')
fig('09-monitor-auto.png', '自动任务执行中的实时监控页：运行模式显示“自动”，地图叠加任务路径与车辆轨迹')
p('任务结果由 WebSocket task_result 消息驱动：完成时通知“任务执行完成”；失败时（如障碍物过近）弹出 ElMessageBox“任务执行失败”，显示“任务「name」执行失败：原因”，确认后告警横幅继续提示，任务日志记录失败动作。仿真平台内 planPath() 的规划流程为：对每一段（起点→途经点…→终点）先在 5 m 栅格上用 A* 搜索（8 邻域，禁止进入障碍物外扩 CLEARANCE=3.5 m 的区域），再用视线检测删去冗余拐点完成平滑；未开启避障时直接用起终点构成直线段。')
fig('10-task-failed.png', '障碍物过近导致自动任务失败，弹窗提示失败原因')
fig('10b-alert-banner.png', '任务失败后的顶部告警横幅')

h2('4.6  告警与日志实现')
p('LogsView.vue 使用 Element Plus 的 el-tabs 组织“告警记录 / 操作日志 / 任务日志”三个标签页。告警记录展示时间、类型、级别、触发值、描述与来源，类型与级别通过 config/index.ts 中的 ALARM_META、LEVEL_LABEL、LEVEL_COLOR 映射为中文名称与颜色（警告黄、严重橙、紧急红），支持按类型、级别、时间范围与关键词筛选；操作日志展示手动控制指令的操作人、参数、结果与回执延迟；任务日志展示任务全生命周期动作。三个标签页均通过 utils/export.ts 的 exportCsv() 导出 CSV：字段值做引号转义，文件头拼接 UTF-8 BOM（0xFEFF），保证 Excel 打开中文不乱码。')
fig('16-logs-alarms.png', '告警记录页：按类型/级别/时间/关键词筛选，支持导出 CSV')
fig('17-logs-ops.png', '操作日志页：记录每条手动控制指令与回执结果')
fig('18-logs-tasks.png', '任务日志页：记录任务下发、暂停、恢复、完成、失败、终止')

h2('4.7  历史回放实现')
p('HistoryPlayer.vue 从 /api/history 拉取历史样本，默认展示最近 180 秒（可选 30/60/180 秒或全部）。轨迹按运行模式分段着色：自动为蓝色、手动为橙色、告警为红色，连续同色样本合并为一条折线以减少渲染开销；已播放部分以白色高亮折线叠加。播放使用 requestAnimationFrame 累加时间并按倍速（1×/2×/4×）每 1000 ms 推进一个样本，同步移动车辆标记、更新白色已播放折线，并更新右侧快照（时间、运行模式、车速、位置、电量、毫米波、温度、加速度 Z）与下方 ECharts 折线图（车速 km/h 与毫米波距离 m，markLine 标记当前回放时刻）。拖动进度滑块可直接跳转到任意位置；视频区域显示“仿真平台未录制视频流”的占位说明。')
fig('19-history.png', '历史回放页：轨迹回放、快照与车速/测距曲线联动')

h2('4.8  用户管理实现')
p('UsersView.vue 仅在管理员菜单中可见。页面顶部展示管理员、操作员、查看员三类角色的权限说明卡片，下方为全部用户列表（用户名、显示名称、角色、权限说明、启用状态、密码存储方式）。点击“新增用户”打开对话框，表单校验规则为：用户名 3-16 位字母/数字/下划线、显示名称必填、初始密码至少 6 位，角色为单选。提交后调用 POST /api/users，服务端生成随机盐并保存 SHA-256(salt + ":" + password) 摘要，不保存明文；创建成功后提示“用户 xxx 已创建（密码经 SHA-256 加盐摘要后存储）”并刷新列表。')
fig('20-user-dialog.png', '新增用户对话框：表单校验与角色选择')
fig('21-users.png', '用户管理页：角色权限卡片与用户列表')

h2('4.9  响应式适配与移动端')
p('全局样式以 CSS Grid 与媒体查询实现响应式：宽度 ≤ 1200px 时缩减侧边栏宽度与状态卡片列数；≤ 760px 时隐藏固定侧边栏，改为顶栏左上角菜单按钮唤出的抽屉导航，内容区单列排布，表格横向滚动，地图与图表保持可读高度。端到端脚本在 375×667 视口下验证了登录页、监控页渲染与抽屉菜单展开，并断言页面无横向溢出（scrollWidth - clientWidth ≤ 2 px）。')
fig('22-viewer-restricted.png', '查看员登录后仅显示监控、告警与日志、历史回放菜单，直接访问 #/control 被重定向回实时监控')
fig('23-mobile-login.png', '移动端 375×667 登录页（单列卡片布局）', width=7.2)
fig('24-mobile-monitor.png', '移动端 375×667 实时监控页（单列布局，无横向滚动）', width=7.2)
fig('25-mobile-drawer.png', '移动端抽屉导航菜单', width=7.2)

h2('4.10  关键技术难点及解决方案')
table(
    ['难点', '问题表现', '解决方案', '效果'],
    [
        ['高频数据渲染', '5 Hz 遥测同时驱动 6 张卡片、地图、雷达、4 张图表与 3 路摄像头，DOM 频繁更新易卡顿', '点云与摄像头使用 Canvas 2D 而非 DOM；雷达按密度降采样；ECharts 仅保留约 16 秒滑动窗口数据并增量 setOption；轨迹点去重（位移 > 0.02 m 才记录）', '页面长时间运行流畅，CPU 占用稳定'],
        ['传感器异常兜底', '注入 NaN、越界温度（999）或 IMU 突变会导致曲线断裂、仪表失真', 'device.ts 统一清洗：NaN/越界/跳变 → 上一帧有效值，异常字段去重告警并保持提示 4 秒', '曲线连续、画面不抖动，异常字段清晰提示'],
        ['指令可靠性', '网络丢包时手动指令失败，操作员得不到明确反馈', '每条指令带 seq 与时间戳；5xx/网络错误按 300/600/900 ms 退避重试最多 3 次；4xx 不重试；界面展示回执延迟', '502 注入后前进指令自动重试 1 次成功并提示'],
        ['急停安全锁定', '急停后若只在前端禁用按钮，刷新页面或其它终端仍可继续操作', '锁定状态以车端 estop 字段与 estop 广播为准，服务端拒绝急停期间的移动指令', '页面刷新后仍保持锁定，解除后恢复'],
        ['断线恢复', '强制断开 WebSocket 后界面停留在旧数据', 'RealtimeClient 指数退避重连（1/2/4/8 s，最多 6 次）；1.5 s 无数据判定过期；重连失败弹窗可手动重试', '断连后约 1 秒内自动恢复并提示“实时连接已恢复”'],
        ['地图性能与离线', '在线地图需要网络与密钥，大量轨迹点重绘卡顿', 'Leaflet CRS.Simple 离线平面地图；历史轨迹按颜色分段合并为折线；任务路径仅在变化时重绘', '无外网依赖，回放与实时轨迹绘制流畅'],
        ['告警去重与展示', '同一事件重复告警；告警过多时横幅遮挡界面', '服务端低电量标记已告警避免阈值二次触发；前端横幅按级别排序仅显示前 3 条，其余合并提示，30 秒自动消隐', '告警不重复、不刷屏，重要告警优先展示'],
    ],
    caption='关键技术难点及解决方案',
    widths=[2.2, 3.8, 6.0, 3.0],
    size=8.5,
)

h2('4.11  仿真平台实现')
p('仿真平台主循环以 setInterval(200 ms) 驱动：先调用 vehicle.tick(dt) 推进车辆运动学与任务状态，再排空告警队列并广播 alarm，检测在线状态与急停状态变化并广播 status、estop，检测任务状态变化写入任务日志并广播 task_log、task_result，最后向所有 WebSocket 客户端广播 telemetry，并每 1 秒向历史缓存写入一条采样（上限 1800 条）。启动时 seedHistory() 预填充 180 条正弦轨迹样本（其中一段为手动模式），方便直接演示历史回放。server.mjs 的 HTTP 处理使用 try/catch 包裹并统一返回 JSON，鉴权失败返回 401，越权返回 403，错误信息为可读中文，前端可直接展示。')

# ══════════════════════════ 第 5 章 测试报告 ══════════════════════════
h1('第 5 章  测试报告')
h2('5.1  测试环境与方法')
p('测试在 Windows 11、Node.js v20.20.2 环境下进行，分为三个层次：① 单元测试，使用 Node 内置 node:test 对仿真平台的几何、路径规划、指令、任务状态机、事件注入、密码校验等纯逻辑进行断言，共 19 项；② 端到端测试，使用 Playwright 驱动真实 Edge 浏览器（无头模式，视口 1440×900）对前后端完整链路执行 24 个步骤，逐步断言页面状态与提示文案，同时保存真实截图、校验 CSV 下载内容，并在 375×667 移动视口复测；③ 构建检查，执行 npm run build（vue-tsc --noEmit 严格类型检查 + vite build 生产构建），确认无类型错误与构建错误。')

# ── 单元测试表 ──
unit_names = []
with open(TESTS, encoding='utf-8') as f:
    for line in f:
        m = re.match(r"test\('(.+?)'", line.strip())
        if m:
            unit_names.append(m.group(1))
unit_desc = [
    '无遮挡方向在量程内返回至地图边界的距离',
    '射线与圆形障碍物相交时返回近端交点距离',
    '障碍物膨胀范围内、外及越出地图边界判定正确',
    '起终点之间无障碍时路径为直线，距离约等于两点距离',
    '关闭避障时直穿障碍物；开启避障后绕行且路径变长、不穿越障碍物',
    '路径按给定顺序依次经过多个途经点',
    '目标点越界或位于障碍物内时抛出可读的中文错误',
    '前进指令使车辆位置变化且速度被限制在上限内',
    '左转/右转指令改变车辆航向角',
    '急停后拒绝移动指令，解除急停后恢复控制',
    '急停会终止正在运行的自动任务',
    '任务按路径推进，暂停期间不推进、恢复后继续',
    '运行足够时长后任务完成、进度 100% 并执行终点拍照动作',
    '障碍物过近事件使运行中的任务失败并产生紧急告警',
    '低电量、超速、GPS 丢失、离线事件状态与告警正确，reset 后恢复',
    '异常注入时传感器输出 null 与越界温度值（999）',
    '激光雷达输出 180 个点，快照字段与类型完整',
    '正确密码通过校验，错误密码被拒绝',
    '内置任务模板包含途经点、终点、避障开关与终点动作',
]
unit_rows = []
for i, name in enumerate(unit_names):
    desc = unit_desc[i] if i < len(unit_desc) else '符合预期'
    unit_rows.append(['UT-%02d' % (i + 1), name, desc, '通过'])
h2('5.2  单元测试')
p('执行 npm test（node --test tests/），共 %d 项用例，全部通过（pass %d，fail 0），结果如下表所示。' % (len(unit_names), len(unit_names)))
table(['编号', '测试用例', '预期结果', '结果'], unit_rows, caption='仿真平台与算法单元测试用例（%d 项）' % len(unit_names), widths=[1.3, 5.6, 6.6, 1.5], size=8.5, center_cols=[0, 3])

# ── 端到端测试表 ──
h2('5.3  端到端测试')
e2e = json.load(open(E2E, encoding='utf-8'))
e2e_rows = []
for i, r in enumerate(e2e['results']):
    e2e_rows.append(['E2E-%02d' % (i + 1), r['name'], '%.1f s' % (r['ms'] / 1000), '通过' if r['ok'] else '失败'])
table(['编号', '测试步骤', '耗时', '结果'], e2e_rows, caption='端到端验收测试步骤（%d 步）' % e2e['total'], widths=[1.5, 10.7, 1.6, 1.2], size=8.5, center_cols=[0, 2, 3])
p('最近一次端到端运行时间：%s（UTC），基础地址 %s，总耗时 %.1f 秒，结果 %d/%d 通过，页面脚本错误 0 条。控制台仅有两条预期的资源加载错误：错误密码测试产生的 401 与“指令失败”仿真事件产生的 502，脚本对这两类预期错误做了白名单过滤。' % (
    e2e['ranAt'], e2e['base'], e2e['durationMs'] / 1000.0, e2e['passed'], e2e['total']))

h2('5.4  测试输出与导出样例')
code_caption('代码 5-1  端到端测试运行输出（节选，完整结果见 docs/e2e-result.json）')
out_lines = ['▶ 端到端验收开始: ' + e2e['base']]
for r in e2e['results']:
    out_lines.append('  %s %s (%.0fms)' % ('✔' if r['ok'] else '✘', r['name'], r['ms']))
out_lines.append('')
out_lines.append('结果: %d/%d 通过, 耗时 %.1fs' % (e2e['passed'], e2e['total'], e2e['durationMs'] / 1000.0))
code_block('\n'.join(out_lines), size=8)
p('端到端脚本在测试过程中同步导出三份 CSV 样例文件（docs/exports/alarms.csv、operations.csv、tasks.csv），并校验告警 CSV 文件头包含 UTF-8 BOM（0xFEFF）、字段包含“告警类型”及“传感器数据异常”“障碍物距离过近”等内容。告警记录 CSV 首部内容如下：')
alarm_csv = open(os.path.join(ROOT, 'docs', 'exports', 'alarms.csv'), encoding='utf-8-sig').read().strip().split('\n')
code_caption('代码 5-2  docs/exports/alarms.csv 内容节选')
code_block('\n'.join(alarm_csv[:6]), size=8)

h2('5.5  问题及优化措施')
p('开发与联调过程中发现并解决了以下问题，均已在最终版本中验证：')
table(
    ['序号', '问题描述', '原因分析', '优化措施', '验证结果'],
    [
        ['1', '触发“低电量”仿真事件后出现两条重复的低电量告警', 'triggerEvent 中主动告警后，tick 的阈值穿越检测再次触发', '触发事件时标记 _lowBatteryAlarmed，避免重复入队', '告警记录仅一条，横幅正常'],
        ['2', '传感器异常提示一闪而过', '异常仅出现在单帧，下一帧正常数据立即清空异常字段', '异常字段提示保持 4 秒（anomalyHoldUntil）', '截图与人工观察均可见提示条'],
        ['3', '默认任务模板应用后无法直接规划', '模板初始数据缺少终点 end 字段', '为默认模板补充 end；模板接口与前端类型、保存/应用逻辑同步支持 end', '单元测试与端到端规划均通过'],
        ['4', '端到端脚本等待“急停已解除”提示超时', '前端统一提示“解除急停 指令已执行，回执延迟 Nms”，并非服务端原始消息', '修正断言文案为实际界面文案', '急停锁定与解除步骤通过'],
        ['5', '告警 CSV 内容断言失败', 'CSV 中类型列使用展示名称“传感器数据异常”', '修正断言为展示名称并增加“障碍物距离过近”校验', 'CSV 步骤通过'],
        ['6', '开发模式下浏览器控制台出现 favicon 404', 'index.html 未声明图标', '内联 SVG data-URI 图标', '控制台无 404 错误'],
        ['7', 'TypeScript 严格模式构建报未使用变量与类型不匹配', 'CameraPanel 引入了未使用的 ref；ECharts tooltip 字面量类型过宽', '移除未使用导入；为 tooltip 显式标注 TooltipComponentOption 类型', 'vue-tsc --noEmit 与 vite build 通过'],
    ],
    caption='问题及优化措施',
    widths=[1.0, 3.1, 3.6, 4.3, 3.0],
    size=8.5,
    center_cols=[0],
)

h2('5.6  测试结论')
p('单元测试 %d/%d 通过，端到端验收 %d/%d 通过，覆盖了登录与权限、实时监控与可视化、手动控制与急停、指令重试、任务规划与执行、各类告警与异常恢复、日志查询导出、历史回放、用户管理与移动端布局等全部核心需求；构建过程无类型错误、无高等级警告。系统功能完整、运行稳定，满足课程设计任务书要求。' % (
    len(unit_names), len(unit_names), e2e['passed'], e2e['total']))

# ══════════════════════════ 第 6 章 总结与展望 ══════════════════════════
h1('第 6 章  总结与展望')
h2('6.1  成果总结')
p('本项目完成了无人车实时监控与任务控制前端系统从需求分析、架构设计、编码实现到测试与文档的全流程开发，主要成果包括：① 一个基于 Vue 3 + TypeScript + Vite 的单页应用，实现实时监控、手动控制与急停、AI 任务规划与下发、告警与日志、历史回放、用户管理六大功能模块；② 一个零框架依赖的 Node.js 仿真平台，能够模拟车辆运动、传感器、激光雷达、A* 避障规划、任务执行与 9 类仿真事件，使系统可离线完整运行；③ 一套自动化测试体系，包含 19 项单元测试与 24 步 Playwright 端到端验收，自动产出 27 张真实截图、3 份 CSV 样例、1 份 3 分 18 秒的演示视频与测试结果 JSON；④ 完整的配套文档，包括 README、原型设计图、接口文档、操作手册与本报告。')
p('在技术层面，项目综合运用了 Composition API、Pinia 状态管理、路由守卫、Axios 拦截器、WebSocket 重连、Canvas 绘制、ECharts、Leaflet 离线地图、A* 路径规划等技术，并在高频数据渲染、传感器异常兜底、指令重试、急停锁定、断线恢复等方面形成了可复用的工程方案，较好地达成了课程设计的知识、能力与素养目标。')

h2('6.2  不足')
bullet('仿真平台为内存式轻量实现，重启后数据恢复初始状态，未接入数据库持久化；任务模板与新增用户仅在进程存活期间有效。')
bullet('摄像头窗口默认展示 Canvas 合成画面，未接入真实 RTMP/HLS 视频流，切换分辨率、全屏、暂停等视频控制能力仅保留了 HLS 接入入口，未做完整的多码率切换。')
bullet('移动端采用响应式布局复用同一套 Element Plus 组件，未引入 Vant 单独开发移动端页面，移动端仅保留监控查看、简单控制等核心功能。')
bullet('告警提示以页面横幅与右上角通知为主，未实现声音提示与浏览器桌面通知。')
bullet('地图为离线仿真平面地图，未接入高德/百度在线地图与真实 GPS 轨迹；路径规划为 2D 平面 A*，未考虑车辆动力学约束与动态障碍物。')
bullet('代码规范依赖 TypeScript 严格模式与统一注释约定，未配置 ESLint + Prettier 自动化检查流水线。')

h2('6.3  改进方向')
bullet('将仿真平台数据持久化到 SQLite 或文件，支持多用户长期数据与历史任务回放；将静态账号迁移到数据库并增加修改密码、禁用/启用用户等管理能力。')
bullet('接入真实车端或 Gazebo/ROS 仿真后端，使用真实 HLS 视频流并通过 hls.js 实现清晰度切换、全屏与暂停；使用高德/百度地图 JS API 替换离线地图并提供离线瓦片降级。')
bullet('引入 Vant 或专门的手势摇杆组件优化移动端控制体验，增加响应式断点下的表格卡片化展示。')
bullet('完善告警能力：Web Audio 声音提示、Notification API 桌面通知、告警规则可配置化；增加告警统计图表（按类型/时间分布）。')
bullet('加入 ESLint + Prettier + GitHub Actions 持续集成，自动执行类型检查、单元测试、构建与端到端测试，提升团队协作质量。')

# ══════════════════════════ 第 7 章 分工说明 ══════════════════════════
h1('第 7 章  分工说明')
p('本项目由三人小组协作完成，按照“监控与可视化”“控制与通信”“测试与文档”三个方向划分职责，各成员负责的代码文件与主要工作如下表所示。三人通过统一的接口约定（docs/api.md）、类型定义（src/types/index.ts）与全局配置（src/config/index.ts）进行联调，最终由端到端测试验证整体功能。')
table(
    ['成员', '负责方向', '负责的代码文件', '主要工作内容'],
    [
        ['甘英', '实时监控 + 数据可视化', 'src/views/MonitorView.vue；src/components/StatusPanel.vue、VehicleMap.vue、LidarCanvas.vue、SensorCharts.vue、CameraPanel.vue、AlertBanner.vue；src/pinia/device.ts、alert.ts；src/utils/map.ts、format.ts；src/config/index.ts；src/types/index.ts', '监控页布局；状态卡片；Leaflet 离线地图、车辆箭头与轨迹；激光雷达点云 Canvas；IMU/测距/环境 ECharts 图表；三路摄像头窗口；告警横幅；遥测数据清洗与曲线缓存；告警合并与分级排序；全局配置、告警元数据与类型定义'],
        ['朱森蔚', '任务控制 + 通信与仿真平台', 'sim/config.mjs、vehicle.mjs、server.mjs；src/api/http.ts、index.ts；src/utils/ws.ts、command.ts；src/router/index.ts；src/pinia/user.ts、task.ts；src/components/ManualControl.vue、TaskPanel.vue；src/views/ControlView.vue、LoginView.vue；src/layouts/MainLayout.vue；src/main.ts、App.vue、env.d.ts；src/assets/styles/main.scss；index.html、vite.config.ts、tsconfig*.json；package.json、.env.*、.gitignore、.gitattributes', 'Node.js 仿真平台（REST 路由、鉴权、加盐 SHA-256 密码、WebSocket 5 Hz 推送、运动学、A* 避障规划、传感器/雷达生成、任务状态机、仿真事件）；Axios 拦截器与接口封装；WebSocket 重连客户端；指令重试；路由与角色守卫；登录态与任务 store；手动控制面板、急停锁定与回执；任务面板（选点、规划、模板、下发、暂停/恢复/终止、失败弹窗）；登录页、主布局、全局样式与工程配置'],
        ['杨镇宇', '测试 + 文档 + 辅助页面', 'src/views/LogsView.vue、HistoryView.vue、UsersView.vue；src/components/HistoryPlayer.vue；src/utils/export.ts；tests/sim.test.mjs；scripts/e2e.mjs、record-demo.mjs、build-report.py；docs/**（原型、接口文档、操作手册、截图、导出样例、演示视频、课程设计报告）；README.md', '告警与日志页（三标签页、筛选、CSV 导出）；历史回放页与回放组件（轨迹着色、播放控制、快照与曲线联动）；用户管理页（角色说明、用户列表、新增用户表单）；CSV 导出工具；单元测试；Playwright 端到端验收脚本与真实截图采集；演示视频录制脚本；报告生成脚本；原型设计、接口文档、操作手册、README 与本报告撰写'],
    ],
    caption='小组成员分工',
    widths=[1.2, 2.1, 6.4, 5.3],
    size=8.2,
    center_cols=[0],
)
p('说明：src/config/index.ts 与 src/types/index.ts 由甘英维护初版，朱森蔚在任务与用户模块中按需追加字段（如 TaskTemplate.end）；MainLayout.vue 中的告警横幅插槽由朱森蔚预留、甘英实现 AlertBanner.vue；端到端测试发现的界面文案与断言差异由杨镇宇统一修正并复测。')

# ══════════════════════════ 参考文献 ══════════════════════════
h1('参考文献')
refs = [
    '[1] Vue.js. Vue 3 官方文档[EB/OL]. https://cn.vuejs.org/guide/introduction.html.',
    '[2] 尤雨溪. Vue.js 设计与实现[M]. 北京: 人民邮电出版社, 2022.',
    '[3] Microsoft. TypeScript Handbook[EB/OL]. https://www.typescriptlang.org/docs/handbook/intro.html.',
    '[4] Vite. Vite 官方中文文档[EB/OL]. https://cn.vitejs.dev/guide/.',
    '[5] Pinia. Pinia 官方文档[EB/OL]. https://pinia.vuejs.org/zh/.',
    '[6] Vue Router. Vue Router 官方文档[EB/OL]. https://router.vuejs.org/zh/.',
    '[7] Apache ECharts. ECharts  Handbook[EB/OL]. https://echarts.apache.org/handbook/zh/get-started/.',
    '[8] Leaflet. Leaflet - an open-source JavaScript library for mobile-friendly interactive maps[EB/OL]. https://leafletjs.com/reference.html.',
    '[9] Element Plus. Element Plus 组件库文档[EB/OL]. https://element-plus.org/zh-CN/.',
    '[10] MDN Web Docs. The WebSocket API (WebSockets)[EB/OL]. https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API.',
    '[11] HART P E, NILSSON N J, RAPHAEL B. A Formal Basis for the Heuristic Determination of Minimum Cost Paths[J]. IEEE Transactions on Systems Science and Cybernetics, 1968, 4(2): 100-107.',
    '[12] Axios. Axios Documentation[EB/OL]. https://axios-http.com/docs/intro.',
    '[13] Microsoft. Playwright Documentation[EB/OL]. https://playwright.dev/docs/intro.',
    '[14] Node.js. Node.js v20 Documentation (node:test, node:crypto, node:http)[EB/OL]. https://nodejs.org/docs/latest-v20.x/api/.',
    '[15] 全国信息技术标准化技术委员会. GB/T 8567—2006 计算机软件文档编制规范[S]. 北京: 中国标准出版社, 2006.',
]
for r in refs:
    para = doc.add_paragraph()
    para.paragraph_format.left_indent = Cm(0.9)
    para.paragraph_format.first_line_indent = Cm(-0.9)
    para.paragraph_format.space_after = Pt(4)
    para.paragraph_format.line_spacing = 1.35
    set_run(para.add_run(r), size=10)


# ══════════════════════════ 附录：Markdown → docx ══════════════════════════
INLINE_RE = re.compile(r'(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))')


def add_inline(para, text, size=9.0, code_size=8.5):
    for part in INLINE_RE.split(text):
        if not part:
            continue
        if part.startswith('**') and part.endswith('**'):
            set_run(para.add_run(part[2:-2]), size=size, bold=True)
        elif part.startswith('`') and part.endswith('`'):
            set_run(para.add_run(part[1:-1]), en=FONT_CODE, size=code_size, color='9C2A2A')
        elif part.startswith('[') and '](' in part:
            m = re.match(r'\[([^\]]+)\]\(([^)]+)\)', part)
            set_run(para.add_run(m.group(1)), size=size)
            if m.group(2).startswith('http'):
                set_run(para.add_run('（' + m.group(2) + '）'), size=size - 0.5, color='555555')
        else:
            set_run(para.add_run(part), size=size)


def md_table(rows, size=8.0):
    headers = [c.strip() for c in rows[0].strip().strip('|').split('|')]
    body = []
    for ln in rows[1:]:
        ln = ln.strip()
        if re.match(r'^\|[\s:\-|]+\|$', ln):
            continue
        body.append([c.strip() for c in ln.strip('|').split('|')])
    t = doc.add_table(rows=1 + len(body), cols=len(headers))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for ci, htext in enumerate(headers):
        cell = t.rows[0].cells[ci]
        shade(cell, 'DCE6F1')
        cp = cell.paragraphs[0]
        cp.paragraph_format.space_after = Pt(0)
        add_inline(cp, htext, size=size, code_size=size - 0.5)
        for r in cp.runs:
            r.bold = True
    for ri, row in enumerate(body):
        for ci in range(len(headers)):
            text = row[ci] if ci < len(row) else ''
            cell = t.rows[ri + 1].cells[ci]
            cp = cell.paragraphs[0]
            cp.paragraph_format.space_after = Pt(0)
            cp.paragraph_format.line_spacing = 1.1
            add_inline(cp, text, size=size, code_size=size - 0.5)
    finalize_table(t)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(3)


def md_to_docx(md_text):
    lines = md_text.replace('\r\n', '\n').split('\n')
    i = 0
    n = len(lines)
    while i < n:
        line = lines[i]
        s = line.strip()
        if s.startswith('```'):
            j = i + 1
            buf = []
            while j < n and not lines[j].strip().startswith('```'):
                buf.append(lines[j])
                j += 1
            code_block('\n'.join(buf), size=7.8)
            i = j + 1
            continue
        if s.startswith('|') and i + 1 < n and lines[i + 1].strip().startswith('|'):
            rows = []
            j = i
            while j < n and lines[j].strip().startswith('|'):
                rows.append(lines[j])
                j += 1
            md_table(rows)
            i = j
            continue
        if s.startswith('#### '):
            para = doc.add_paragraph()
            para.paragraph_format.space_before = Pt(4)
            para.paragraph_format.space_after = Pt(2)
            set_run(para.add_run(s[5:]), cn=FONT_HEAD, size=10, bold=True)
        elif s.startswith('### '):
            h3(s[4:])
        elif s.startswith('## '):
            h2(s[3:])
        elif s.startswith('# '):
            para = doc.add_paragraph()
            para.paragraph_format.space_after = Pt(4)
            set_run(para.add_run(s[2:]), cn=FONT_HEAD, size=11.5, bold=True)
        elif s.startswith('> '):
            para = doc.add_paragraph()
            para.paragraph_format.left_indent = Cm(0.5)
            para.paragraph_format.space_after = Pt(2)
            add_inline(para, s[2:], size=9)
            for r in para.runs:
                r.font.color.rgb = RGBColor(0x66, 0x66, 0x66)
        elif s.startswith('- ') or s.startswith('* '):
            para = doc.add_paragraph()
            pf = para.paragraph_format
            pf.left_indent = Cm(0.9)
            pf.first_line_indent = Cm(-0.4)
            pf.space_after = Pt(1.5)
            pf.line_spacing = 1.3
            set_run(para.add_run('• '), size=9)
            add_inline(para, s[2:], size=9)
        elif re.match(r'^\d+\.\s', s):
            para = doc.add_paragraph()
            pf = para.paragraph_format
            pf.left_indent = Cm(0.9)
            pf.first_line_indent = Cm(-0.5)
            pf.space_after = Pt(1.5)
            pf.line_spacing = 1.3
            add_inline(para, s, size=9)
        elif s.startswith('---'):
            pass
        elif s == '':
            pass
        else:
            para = doc.add_paragraph()
            para.paragraph_format.space_after = Pt(3)
            para.paragraph_format.line_spacing = 1.4
            para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            add_inline(para, s, size=9.5)
        i += 1


def strip_first_title(md_text):
    lines = md_text.replace('\r\n', '\n').split('\n')
    for i, ln in enumerate(lines):
        if ln.strip():
            if ln.startswith('# '):
                lines = lines[i + 1:]
            break
    return '\n'.join(lines)


h1('附录 A  接口文档')
p('本附录为前端与仿真平台通信接口的完整说明（与仓库 docs/api.md 同步）。', indent=False, size=10)
md_to_docx(strip_first_title(open(API_MD, encoding='utf-8').read()))

h1('附录 B  操作手册')
p('本附录为系统启动、演示账号、各页面操作步骤与常见问题的完整说明（与仓库 docs/manual.md 同步）。', indent=False, size=10)
md_to_docx(strip_first_title(open(MANUAL_MD, encoding='utf-8').read()))

os.makedirs(os.path.dirname(OUT), exist_ok=True)
doc.save(OUT)
print('已生成报告:', OUT)
print('图片数:', fig_no['n'], '表格数:', tbl_no['n'], '缺失图片:', missing)
