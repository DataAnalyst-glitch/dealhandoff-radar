#!/usr/bin/env python
"""
Builds the DealHandoff Radar demo video (v8) from real screen captures.

What it does, step by step:
  1. For every slide in SLIDES it asks Microsoft's neural text-to-speech
     (the `edge-tts` package) to read the narration. It saves an mp3 and the
     start time of every spoken word (used to write accurate subtitles).
  2. It draws one 1920x1080 picture per slide with Pillow, in the brand look
     (teal > blue > violet gradient, white outlined titles, yellow accent, product pills).
     Real screens are pasted in as captured; text cards are plain text.
  3. It turns each picture + narration into a clip with ffmpeg (slow zoom), joins the
     clips and writes tools/video/out/DealHandoff_Radar_demo_v8.mp4.
  4. It writes docs/demo.srt from the word timings, so YouTube can show the captions
     itself. There is NO burned-in caption bar, so the two never overlap.

Needs: Python 3, `pip install edge-tts pillow numpy`, and ffmpeg/ffprobe on PATH.
Run from the repository root:  python tools/video/build_video.py

Rules this script follows (see docs/VIDEO_SCRIPT.md):
  * Only things that were verified live are said or shown.
  * Screens are real captures from live Jira sites (files in tools/video/shots).
  * Text cards are plain text; they never imitate app screens.
  * The narration is an AI voice and the video says so.
  * Nothing of ours is drawn in the bottom 170 px, where YouTube shows its captions.
"""
import asyncio
import json
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SHOTS = os.path.join(HERE, 'shots')
AUDIO = os.path.join(HERE, 'audio8')
CLIPS = os.path.join(HERE, 'clips8')
OUT = os.path.join(HERE, 'out')
SRT = os.path.join(ROOT, 'docs', 'demo.srt')
for d in (AUDIO, CLIPS, OUT):
    os.makedirs(d, exist_ok=True)

VOICE = 'en-US-AndrewNeural'   # AI voice; disclosed on the title and last slides
W, H = 1920, 1080
FPS = 25
LEAD = 0.3    # seconds of silence before the voice starts on each slide
TAIL = 0.5    # seconds of silence after it

# Brand palette (same as the YouTube thumbnail)
TEAL = (0, 196, 204)
BLUE = (52, 96, 255)
VIOLET = (190, 60, 230)
YELLOW = (255, 235, 59)
WHITE = (255, 255, 255)
OUTLINE = (18, 20, 60)
RED = (255, 40, 60)
PILLS = {'Jira': (255, 112, 67), 'Rovo': (255, 64, 129), 'Teamwork Graph': (0, 200, 83), 'Forge': (52, 96, 255)}

FONT_R = 'C:/Windows/Fonts/segoeui.ttf'
FONT_B = 'C:/Windows/Fonts/segoeuib.ttf'

CHAPTERS = ['Problem', 'Install', 'Control Center', 'Teamwork Graph', 'Deal Intelligence', 'Rovo', 'Humans decide', 'Impact']
DISCLOSURE = 'Narration is an AI-generated voice. Screens are real captures from live Jira sites.'

# Each slide has a chapter index (ch), the narration (say) and one of:
#   hook  : a real screen with red highlight boxes and a big two-line hook
#   title : the title card with product pills
#   card  : (title, lines) text card; a line may be (pill, text)
#   image : a real screen, optionally with callouts beside it
SLIDES = [
    dict(ch=0, hook=('3 deals went cold.', 'Nobody noticed.'), image='cc_stalled.png',
         boxes=[(384, 172, 1344, 258), (384, 367, 1344, 707)],   # in capture pixels: the stat boxes and the three deals
         say='Three deals went cold. Nobody noticed.'),
    dict(ch=0, title=True, foot=DISCLOSURE,
         say='DealHandoff Radar. A Jira app that makes the handoff gap visible.'),
    dict(ch=0, card=('A deal rarely fails in one big moment.', ['It slips in the gap between teams.']),
         say='A real estate deal rarely fails in one big moment. It slips in the gap between teams: a handoff nobody accepts, a closing date that passes, and nobody notices until the client calls.'),
    dict(ch=0, card=('Reads by default. Writes only after you confirm.', ['It never accepts or closes a deal or a handoff.', 'Humans decide.']),
         say='It reads by default, writes only after you confirm, and never accepts or closes a deal or a handoff. People decide.'),
    dict(ch=1, image='prod_cc.png',
         say='Install the app on a Jira Cloud site. A deal is just a Jira issue labelled deal, and a handoff is one labelled handoff, so there is nothing to import. This is our demo site.'),
    dict(ch=1, card=('No deals yet? Load sample deals.', ['1.  Open the Control Center on an empty site', '2.  Click Load sample deals', '3.  Pick a project and confirm',
                                                          'About 18 fictional issues are created as ordinary Jira issues.']),
         say='On an empty site, Load sample deals creates about eighteen fictional issues in a project you pick, after you confirm. Running it again creates nothing new. We seeded this demo site with the same code.'),
    dict(ch=2, image='cc_teams.png',
         say='This is the Control Center, and its headline tab is Team Bottleneck. These deals are fictional samples. Deals and handoffs are read live from Jira, '
             'and Teamwork Graph supplies the teams and their members. The app groups stalled deals and pending handoffs by team. '
             'Here Listing Ops holds the most, two stalled deals and two pending handoffs, so it is highlighted, and the banner lists the open linked work behind them.'),
    dict(ch=2, image='cc_stalled_teams.png',
         say='On the Stalled Deals tab, each deal says why it is stalled. These chips are linked work from Teamwork Graph: here, buyer documents still pending, and here, a stamp duty calculation. '
             'And a read-only line shows who has capacity: a teammate in the same team with the fewest open items. It is a suggestion only. Nothing is reassigned. A person decides.'),
    dict(ch=2, image='cc_pending_teams.png',
         say='Pending Handoffs lists handoff issues still waiting to be accepted, with the deal they belong to, any blocker, and what to do next.'),
    dict(ch=3, image='cc_teams.png', crop=(0, 0, 998, 300), boxes=[(14, 50, 548, 82)],
         say='Teamwork Graph supplies the teams and their members. The tab says so: Teamwork Graph, live.'),
    dict(ch=3, flow=True,
         say='Jira gives the deals. Then four read-only Teamwork Graph calls: a user\'s teams, a team\'s members, linked or blocking work, and open items per person. '
             'They run as the signed-in user, with read-only graph scopes, no external calls and no storage.'),
    dict(ch=3, outputs=True,
         say='The output: team grouping, why-stalled chips, and a read-only suggestion of who has capacity. Rovo uses the same data.'),
    dict(ch=4, image='panel_top.png',
         callouts=['Status: STALLED', 'Closing date passed 6 days ago', 'Blocker: SCRUM-77', 'Suggested next step shown'],
         say='Open any deal issue and the Deal Intelligence panel shows the same picture in context. This deal is stalled, its closing date passed six days ago, and it is blocked by another issue.'),
    dict(ch=4, image='panel_twg.png',
         say='Further down, linked and blocking work comes from Teamwork Graph, again labelled live, and lists the blocking issue.'),
    dict(ch=5, image='rovo1.png',
         say='Now the Real Estate Operations Agent, in Rovo chat on the production install. First question: which deals are stalled right now, and why? '
             'It answers from live Jira data, with the closing date reason, the owner and the handoff status for each deal, and a recommended next step.'),
    dict(ch=5, image='rovo2.png',
         say='Second: analyze the risk for one deal, and show its linked or blocking work from Teamwork Graph. The agent returns a high risk level, with the reasons: '
             'the closing date passed, an open blocker, and a handoff still waiting. It lists the linked work from Teamwork Graph. Then it offers to create a follow-up task, and waits for you. '
             'In this recording we did not confirm it, so no write was run.'),
    dict(ch=5, image='rovo_tie.png',
         caption='Teamwork Graph (live) + Jira (live): analyze-handoff-bottlenecks, asked on production 4.5.0',
         say='Third: where are the handoff bottlenecks by team? The answer comes from Jira and Teamwork Graph, both labelled live. In this demo site one owner belongs to ten teams, '
             'so the agent says plainly that there is no single bottleneck team, a tie, and then names the blockers on the two shared stalled deals.'),
    dict(ch=6, card=('Humans decide.', ['7 actions only read or analyze.', '2 actions write: one follow-up task, or one comment.',
                                        'Rovo asks you to confirm first.', 'Never accepts, moves or closes a deal or handoff.']),
         say='Humans decide. Seven actions only read or analyze. Two write, one follow-up task or one comment, and Rovo asks you to confirm first. The app never accepts, moves or closes a deal or a handoff. In this recording, no write was run.'),
    dict(ch=6, card=('Atlassian products used, and why',
                     [('Jira', 'System of record. Deals are plain issues.'),
                      ('Rovo', 'The conversation layer, with a custom agent.'),
                      ('Teamwork Graph', 'Assigned work, linked work, teams and members. Read-only.'),
                      ('Forge', 'Runs as the user. No external calls, no storage.')]),
         say='Four Atlassian products do the work. Jira is the system of record. Rovo is the conversation layer, with a custom agent. Teamwork Graph supplies assigned work, linked work, teams and members, read-only. And Forge runs it all as the user, with no external calls and no storage.'),
    dict(ch=7, card=('Make the handoff gap visible.', ['Missed handoffs show up early.', 'A follow-up takes one confirmation, not a hunt for context.']),
         say='The impact is simple. Missed handoffs become visible early, and a follow-up takes one confirmation instead of a hunt for context. '
             'We make no claim about time or money saved.'),
    dict(ch=7, title=True, close=True, foot=DISCLOSURE,
         say='DealHandoff Radar. See the gap, then let a human close it.'),
]

_font_cache = {}


def font(path, size):
    key = (path, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(path, size)
    return _font_cache[key]


def gradient():
    """Diagonal teal > blue > violet gradient, built once with numpy."""
    ys, xs = np.mgrid[0:H, 0:W]
    t = (xs / W * 0.75 + ys / H * 0.25)          # 0 at top-left, 1 at bottom-right
    stops = [(0.0, TEAL), (0.5, BLUE), (1.0, VIOLET)]
    out = np.zeros((H, W, 3), dtype=np.float32)
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        m = (t >= t0) & (t <= t1)
        f = ((t - t0) / (t1 - t0))[m][:, None]
        out[m] = np.array(c0) * (1 - f) + np.array(c1) * f
    return Image.fromarray(out.astype(np.uint8), 'RGB')


BASE = gradient()


def outlined(draw, xy, text, fnt, fill=WHITE, stroke=7):
    """White text with a dark outline so it reads on every part of the gradient."""
    draw.text(xy, text, font=fnt, fill=fill, stroke_width=stroke, stroke_fill=OUTLINE)


def wrap(draw, text, fnt, max_w):
    words, lines, cur = text.split(), [], ''
    for w in words:
        trial = (cur + ' ' + w).strip()
        if draw.textlength(trial, font=fnt) <= max_w:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def centered(draw, y, text, fnt, fill=WHITE, stroke=7):
    tw = draw.textlength(text, font=fnt)
    outlined(draw, ((W - tw) / 2, y), text, fnt, fill, stroke)


def pill(draw, x, y, label, colour, size=40, min_w=0):
    """Rounded colour pill with white bold text. Returns its width."""
    f = font(FONT_B, size)
    tw = draw.textlength(label, font=f)
    pw = max(int(tw) + 56, min_w)
    ph = size + 28
    draw.rounded_rectangle([x, y, x + pw, y + ph], radius=ph // 2, fill=colour, outline=WHITE, width=4)
    draw.text((x + (pw - tw) / 2, y + 10), label, font=f, fill=WHITE)
    return pw


def chapter_bar(draw, active):
    """Chapter bar along the TOP edge (the bottom is left free for YouTube's captions)."""
    seg = W / len(CHAPTERS)
    draw.rectangle([0, 0, W, 62], fill=(12, 20, 60))
    for i, name in enumerate(CHAPTERS):
        x = i * seg
        on = i == active
        if on:
            draw.rectangle([x + 4, 0, x + seg - 4, 62], fill=YELLOW)
        fnt = font(FONT_B if on else FONT_R, 25)
        tw = draw.textlength(name, font=fnt)
        draw.text((x + (seg - tw) / 2, 14), name, font=fnt, fill=OUTLINE if on else (205, 214, 240))


def disclosure(draw, text):
    """Small dark pill under the chapter bar with the AI-voice note."""
    f = font(FONT_R, 30)
    tw = draw.textlength(text, font=f)
    x = (W - tw) / 2
    draw.rounded_rectangle([x - 26, 80, x + tw + 26, 132], radius=26, fill=(12, 20, 60))
    draw.text((x, 87), text, font=f, fill=YELLOW)


def paste_screen(img, shot, box_w, box_h, top, left=None):
    """Scales a capture to fit the box and pastes it with a white frame. Returns (x, y, scale)."""
    scale = min(box_w / shot.width, box_h / shot.height)
    nw, nh = int(shot.width * scale), int(shot.height * scale)
    shot = shot.resize((nw, nh), Image.LANCZOS)
    x = left if left is not None else (W - nw) // 2
    y = top + (box_h - nh) // 2
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([x - 10, y - 10, x + nw + 10, y + nh + 10], radius=14, fill=WHITE, outline=OUTLINE, width=3)
    img.paste(shot, (x, y))
    return x, y, scale


CALLS = [
    ('atlassianUserInTeams', "a user's teams"),
    ('atlassianTeamMembers', 'the members of a team'),
    ('jiraWorkItemHierarchy', 'blocked-by and linked work'),
    ('atlassianUserAssignedJiraWorkItems', 'open items per person'),
]


def panel(img, box, radius=26, fill=(10, 18, 56, 190)):
    """Dark translucent rounded panel; returns the new image (drawing on it needs a fresh ImageDraw)."""
    overlay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(overlay).rounded_rectangle(box, radius=radius, fill=fill)
    return Image.alpha_composite(img.convert('RGBA'), overlay).convert('RGB')


def arrow(d, x0, x1, y):
    d.line([x0, y, x1 - 14, y], fill=YELLOW, width=12)
    d.polygon([(x1, y), (x1 - 34, y - 26), (x1 - 34, y + 26)], fill=YELLOW)


def render_flow(img):
    """Jira -> Teamwork Graph (4 calls) -> Control Center + Rovo. Plain drawing, not an app screen."""
    d = ImageDraw.Draw(img)
    centered(d, 84, 'How we use Teamwork Graph', font(FONT_B, 84))
    for box in [(50, 215, 395, 765), (455, 215, 1465, 765), (1525, 215, 1870, 480), (1525, 500, 1870, 765)]:
        img = panel(img, box)
    d = ImageDraw.Draw(img)
    # Left: Jira
    pill(d, 80, 245, 'Jira', PILLS['Jira'], size=42, min_w=285)
    for k, t in enumerate(['Deals:', 'issues labelled', '"deal"', 'Handoffs:', 'issues labelled', '"handoff"']):
        d.text((85, 370 + 58 * k), t, font=font(FONT_B if t.endswith(':') else FONT_R, 38), fill=YELLOW if t.endswith(':') else WHITE)
    # Centre: Teamwork Graph with the four calls
    pill(d, 485, 245, 'Teamwork Graph', PILLS['Teamwork Graph'], size=42, min_w=950)
    for k, (name, purpose) in enumerate(CALLS):
        y = 355 + 100 * k
        d.text((495, y), name, font=font(FONT_B, 36), fill=YELLOW)
        d.text((495, y + 44), purpose, font=font(FONT_R, 33), fill=WHITE)
    # Right: the two consumers
    d.text((1555, 238), 'Control Center', font=font(FONT_B, 38), fill=YELLOW)
    for k, t in enumerate(['Team grouping', 'Why-stalled chips', 'Capacity suggestion']):
        d.text((1555, 310 + 52 * k), t, font=font(FONT_R, 33), fill=WHITE)
    d.text((1555, 523), 'Rovo agent', font=font(FONT_B, 38), fill=YELLOW)
    for k, t in enumerate(['Team-aware', 'answers in chat']):
        d.text((1555, 595 + 52 * k), t, font=font(FONT_R, 33), fill=WHITE)
    arrow(d, 398, 452, 490)
    arrow(d, 1468, 1522, 490)
    # Guarantees (kept above y = 870 so the slow zoom never reaches the caption area)
    tag = 'Runs as the signed-in user  \u00b7  read-only graph scopes  \u00b7  no external calls  \u00b7  no storage'
    f = font(FONT_B, 36)
    tw = d.textlength(tag, font=f)
    d.rounded_rectangle([(W - tw) / 2 - 30, 790, (W + tw) / 2 + 30, 852], radius=30, fill=(12, 20, 60), outline=YELLOW, width=3)
    d.text(((W - tw) / 2, 799), tag, font=f, fill=WHITE)
    return img


def render_outputs(img):
    """Three outputs of the calls, each shown with the real crop from the live Control Center."""
    shots = {
        'cc_teams.png': Image.open(os.path.join(SHOTS, 'cc_teams.png')).convert('RGB'),
        'cc_stalled_teams.png': Image.open(os.path.join(SHOTS, 'cc_stalled_teams.png')).convert('RGB'),
    }
    rows = [
        ('Team grouping', 'atlassianUserInTeams + atlassianTeamMembers', shots['cc_teams.png'].crop((20, 196, 985, 336)), 1.3),
        ('Why stalled', 'jiraWorkItemHierarchy', shots['cc_stalled_teams.png'].crop((30, 196, 520, 226)), 1.8),
        ('Who has capacity: a read-only suggestion', 'atlassianUserAssignedJiraWorkItems', shots['cc_stalled_teams.png'].crop((30, 227, 780, 250)), 1.8),
    ]
    d = ImageDraw.Draw(img)
    centered(d, 84, 'What the calls produce', font(FONT_B, 76))
    y = 190
    for title, call, crop, k in rows:
        crop = crop.resize((int(crop.width * k), int(crop.height * k)), Image.LANCZOS)
        h = 76 + crop.height + 24
        img = panel(img, (100, y, 1820, y + h))
        d = ImageDraw.Draw(img)
        d.text((140, y + 10), title, font=font(FONT_B, 38), fill=WHITE)
        cw = d.textlength(call, font=font(FONT_R, 30))
        d.text((1780 - cw, y + 18), call, font=font(FONT_R, 30), fill=YELLOW)
        cx = 140
        d.rounded_rectangle([cx - 8, y + 76 - 4, cx + crop.width + 8, y + 76 + crop.height + 4], radius=10, fill=WHITE)
        img.paste(crop, (cx, y + 76))
        y += h + 12
    return img



def render_slide(i, s):
    img = BASE.copy()
    d = ImageDraw.Draw(img)

    if 'hook' in s:
        # Big two-line hook on top, real Control Center below with red highlight boxes.
        centered(d, 92, s['hook'][0], font(FONT_B, 112))
        centered(d, 222, s['hook'][1], font(FONT_B, 112), fill=YELLOW)
        shot = Image.open(os.path.join(SHOTS, s['image'])).convert('RGB')
        x, y, sc = paste_screen(img, shot, 1450, 440, 408)   # ends at ~858; the slow zoom (up to 4%) keeps it above y=910
        for (x0, y0, x1, y1) in s['boxes']:
            d.rounded_rectangle([x + x0 * sc - 6, y + y0 * sc - 6, x + x1 * sc + 6, y + y1 * sc + 6], radius=10, outline=RED, width=8)
    elif s.get('title'):
        centered(d, 250, 'DealHandoff Radar', font(FONT_B, 170), stroke=10)
        centered(d, 470, 'See the gap. Let a human close it.' if s.get('close') else 'Make the handoff gap visible.', font(FONT_B, 66), fill=YELLOW, stroke=6)
        names = ['Jira', 'Rovo', 'Teamwork Graph']
        widths = [d.textlength(n, font=font(FONT_B, 44)) + 56 for n in names]
        total = sum(widths) + 40 * (len(names) - 1)
        px = (W - total) / 2
        for n, w in zip(names, widths):
            pill(d, px, 620, n, PILLS[n], size=44)
            px += w + 40
        centered(d, 760, 'Built on Atlassian Forge', font(FONT_R, 44), stroke=5)
    elif 'card' in s:
        title, lines = s['card']
        ft = font(FONT_B, 84)
        fl = font(FONT_B, 46)
        title_lines = wrap(d, title, ft, W - 260)
        rows = []
        for ln in lines:
            tag, text = ln if isinstance(ln, tuple) else (None, ln)
            sub = wrap(d, text, fl, 1080 if tag else 1500)
            rows.append((tag, sub, 30 + 58 * len(sub)))
        # Centre the whole block between the chapter bar and the caption-free bottom margin.
        block_h = 104 * len(title_lines) + 70 + sum(r[2] + 22 for r in rows)
        y = 62 + max(20, (H - 62 - 170 - block_h) // 2)
        for ln in title_lines:
            centered(d, y, ln, ft)
            y += 104
        d.rounded_rectangle([W / 2 - 150, y + 6, W / 2 + 150, y + 18], radius=6, fill=YELLOW)
        y += 64
        overlay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        layout, ry = [], y
        for tag, sub, rh in rows:
            layout.append((tag, sub, ry, rh))
            od.rounded_rectangle([160, ry, W - 160, ry + rh], radius=26, fill=(10, 18, 56, 175))
            ry += rh + 22
        img = Image.alpha_composite(img.convert('RGBA'), overlay).convert('RGB')
        d = ImageDraw.Draw(img)
        for tag, sub, ry, rh in layout:
            tx = 200
            if tag:
                pill(d, 190, ry + (rh - 78) // 2, tag, PILLS[tag], size=40, min_w=400)
                tx = 630
            for k, t in enumerate(sub):
                if tag:
                    d.text((tx, ry + 15 + 58 * k), t, font=fl, fill=WHITE)
                else:
                    tw = d.textlength(t, font=fl)
                    d.text(((W - tw) / 2, ry + 15 + 58 * k), t, font=fl, fill=WHITE)
    elif s.get('flow'):
        img = render_flow(img)
    elif s.get('outputs'):
        img = render_outputs(img)
    else:
        shot = Image.open(os.path.join(SHOTS, s['image'])).convert('RGB')
        if s.get('crop'):
            shot = shot.crop(s['crop'])
        callouts = s.get('callouts')
        if callouts:
            paste_screen(img, shot, 1100, 760, 100, left=70)
            fx = font(FONT_B, 52)
            cy = 250
            for c in callouts:
                d.rounded_rectangle([1240, cy - 10, 1860, cy + 70], radius=22, fill=(10, 18, 56))
                d.rounded_rectangle([1240, cy - 10, 1262, cy + 70], radius=10, fill=YELLOW)
                lines = wrap(d, c, font(FONT_B, 40), 560)
                d.text((1285, cy + 8), lines[0], font=font(FONT_B, 40), fill=WHITE)
                cy += 120
        elif s.get('caption'):
            # A caption pill under the chapter bar; the screen sits lower and a little smaller.
            f = font(FONT_B, 31)
            tw = d.textlength(s['caption'], font=f)
            d.rounded_rectangle([(W - tw) / 2 - 28, 82, (W + tw) / 2 + 28, 138], radius=28, fill=(12, 20, 60))
            d.text(((W - tw) / 2, 90), s['caption'], font=f, fill=YELLOW)
            paste_screen(img, shot, 1700, 690, 160)
        else:
            x, y, sc = paste_screen(img, shot, 1700, 760, 100)
            for (x0, y0, x1, y1) in s.get('boxes', []):      # red highlight boxes, in capture pixels
                d.rounded_rectangle([x + x0 * sc - 6, y + y0 * sc - 6, x + x1 * sc + 6, y + y1 * sc + 6], radius=10, outline=RED, width=8)   # bottom edge incl. frame <= 870 px; x1.04 zoom stays < 910

    d = ImageDraw.Draw(img)
    if s.get('foot'):
        disclosure(d, s['foot'])
    chapter_bar(d, s['ch'])
    path = os.path.join(CLIPS, f'slide_{i:02d}.png')
    img.save(path)
    return path


async def narrate_all():
    """One mp3 + word timings (json) per slide; skips slides already done."""
    import edge_tts
    for i, s in enumerate(SLIDES):
        mp3 = os.path.join(AUDIO, f'slide_{i:02d}.mp3')
        js = os.path.join(AUDIO, f'slide_{i:02d}.json')
        if os.path.exists(mp3) and os.path.exists(js):
            continue
        words = []
        comm = edge_tts.Communicate(s['say'], VOICE, rate='-4%', boundary='WordBoundary')
        with open(mp3, 'wb') as f:
            async for chunk in comm.stream():
                if chunk['type'] == 'audio':
                    f.write(chunk['data'])
                elif chunk['type'] == 'WordBoundary':
                    words.append((chunk['text'], chunk['offset'] / 1e7, (chunk['offset'] + chunk['duration']) / 1e7))
        with open(js, 'w', encoding='utf-8') as f:
            json.dump(words, f)


def probe_seconds(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr)
        sys.exit(1)


def srt_time(t):
    ms = int(round(t * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'


def wrap_cue(text, width=42):
    """Splits cue text into lines of at most `width` characters."""
    lines, line = [], ''
    for w in text.split():
        if line and len(line) + 1 + len(w) > width:
            lines.append(line)
            line = w
        else:
            line = (line + ' ' + w).strip()
    lines.append(line)
    return lines


def with_punctuation(words, say):
    """The voice service returns words without punctuation; put it back from the narration text."""
    tokens = say.split()
    split = []                                   # the service sometimes returns "Real Estate" as ONE word
    for text, a, b in words:
        parts = text.split()
        step = (b - a) / max(len(parts), 1)
        split += [(p, a + k * step, a + (k + 1) * step) for k, p in enumerate(parts)]
    words = split
    if len(tokens) != len(words):
        print('warning: word count differs from narration; subtitles for this slide keep no punctuation')
        return words
    return [(tok, w[1], w[2]) for tok, w in zip(tokens, words)]


def cues_for_slide(words, start, say):
    """Groups spoken words into subtitle cues: at most 2 lines of 42 characters each."""
    words = with_punctuation(words, say)
    cues, cur = [], []
    def flush():
        if cur:
            text = ' '.join(w[0] for w in cur).replace('A P I', 'API')
            cues.append([start + cur[0][1], start + cur[-1][2], '\n'.join(wrap_cue(text))])
            cur.clear()
    for w in words:
        # Never let a cue grow past two lines: close it first if this word would not fit.
        if cur and len(wrap_cue(' '.join(x[0] for x in cur + [w]))) > 2:
            flush()
        cur.append(w)
        text = ' '.join(x[0] for x in cur)
        if (w[0].endswith(('.', '?', '!')) and len(text) > 20) or (w[0].endswith((',', ':')) and len(text) > 45):
            flush()
    flush()
    return cues


def write_srt(starts):
    """Subtitles from the word timings (the voice starts LEAD seconds into each clip)."""
    cues = []
    for i, st in enumerate(starts):
        words = json.load(open(os.path.join(AUDIO, f'slide_{i:02d}.json'), encoding='utf-8'))
        cues += cues_for_slide(words, st + LEAD, SLIDES[i]['say'])
    for a, b in zip(cues, cues[1:]):       # never let two cues overlap
        a[1] = min(a[1] + 0.15, b[0] - 0.02)
    with open(SRT, 'w', encoding='utf-8', newline='\n') as f:
        for n, (a, b, text) in enumerate(cues, 1):
            f.write(f'{n}\n{srt_time(a)} --> {srt_time(b)}\n{text}\n\n')
    print('wrote', SRT, len(cues), 'cues')


def main():
    asyncio.run(narrate_all())
    if '--srt-only' in sys.argv:             # rewrite the subtitles from the clips already rendered
        starts, t = [], 0.0
        for i in range(len(SLIDES)):
            starts.append(t)
            t += probe_seconds(os.path.join(CLIPS, f'clip_{i:02d}.mp4'))
        write_srt(starts)
        return
    clips, starts = [], []
    t = 0.0
    for i, s in enumerate(SLIDES):
        png = render_slide(i, s)
        mp3 = os.path.join(AUDIO, f'slide_{i:02d}.mp3')
        dur = probe_seconds(mp3) + LEAD + TAIL
        frames = int(dur * FPS)
        clip = os.path.join(CLIPS, f'clip_{i:02d}.mp4')
        # Slow zoom 1.00 -> 1.04. The still is upscaled 2x first so the zoom stays smooth.
        vf = (f"scale={W*2}:{H*2},zoompan=z='1+0.04*on/{frames}':x='iw/2-(iw/zoom/2)':y='0':d={frames}:s={W}x{H}:fps={FPS},format=yuv420p")
        run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-i', png, '-i', mp3,
             '-filter_complex', f"[0:v]{vf}[v];[1:a]adelay={int(LEAD*1000)}|{int(LEAD*1000)},apad=pad_dur=1[a]",
             '-map', '[v]', '-map', '[a]', '-t', f'{dur:.2f}', '-r', str(FPS),
             '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', clip])
        real = probe_seconds(clip)          # use the real clip length so subtitles do not drift
        clips.append(clip)
        starts.append(t)
        t += real
        print(f'slide {i:02d}  {real:5.1f}s  (total {t:5.1f}s)')
    lst = os.path.join(CLIPS, 'list.txt')
    with open(lst, 'w', encoding='utf-8') as f:
        for c in clips:
            f.write("file '" + c.replace('\\', '/') + "'\n")
    final = os.path.join(OUT, 'DealHandoff_Radar_demo_v8.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', final])
    print('wrote', final, f'{probe_seconds(final):.1f}s')

    write_srt(starts)


if __name__ == '__main__':
    main()
