#!/usr/bin/env python
"""
Builds the DealHandoff Radar demo video (v5) from real screen captures.

What it does, step by step:
  1. For every slide in SLIDES it asks Microsoft's neural text-to-speech
     (the `edge-tts` package) to read the narration, and saves it as an mp3.
  2. It draws one 1920x1080 picture per slide with Pillow: the captured
     screen (or a plain text card), a caption, and a chapter bar at the bottom.
  3. It turns each picture + narration into a short clip with ffmpeg (with a slow
     zoom), joins the clips, and writes tools/video/out/DealHandoff_Radar_demo_v5.mp4.

Needs: Python 3, `pip install edge-tts pillow`, and ffmpeg/ffprobe on PATH.
Run from the repository root:  python tools/video/build_video.py

Rules this script follows (see docs/VIDEO_SCRIPT.md):
  * Only things that were verified live are said or shown.
  * Screens are real captures from live Jira sites (files in tools/video/shots).
  * Text cards are plain text; they never imitate app screens.
  * The narration is an AI voice and the video says so.
"""
import asyncio
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, 'shots')
AUDIO = os.path.join(HERE, 'audio')
CLIPS = os.path.join(HERE, 'clips')
OUT = os.path.join(HERE, 'out')
for d in (AUDIO, CLIPS, OUT):
    os.makedirs(d, exist_ok=True)

VOICE = 'en-US-AndrewNeural'   # AI voice; disclosed on the first and last slide
W, H = 1920, 1080
FPS = 25

# Colours
NAVY = (11, 27, 51)
PANEL = (255, 255, 255)
BLUE = (76, 154, 255)
GREEN = (54, 179, 126)
WHITE = (255, 255, 255)
GREY = (160, 174, 192)
AMBER = (255, 171, 0)

FONT_R = 'C:/Windows/Fonts/segoeui.ttf'
FONT_B = 'C:/Windows/Fonts/segoeuib.ttf'
FONT_L = 'C:/Windows/Fonts/segoeuil.ttf'

CHAPTERS = ['Problem', 'Install', 'Control Center', 'Deal Intelligence', 'Rovo', 'Humans decide', 'Impact']

DISCLOSURE = 'Narration is an AI-generated voice. Screens are real captures from live Jira sites.'

# Each slide: chapter index, narration, and either an image or a text card.
#   image   : file in shots/
#   caption : one line under the screen
#   callouts: short bullet lines shown beside a tall screen
#   card    : (title, [lines]) for a text-only slide
SLIDES = [
    dict(ch=0, card=('A deal rarely fails in one big moment.', ['It slips in the gap between teams.']), foot=DISCLOSURE,
         say='A real estate deal rarely fails in one big moment. It slips in the gap between teams. '
             'Sales sends a handoff, legal never accepts it, the closing date passes, and nobody notices until the client calls. '
             'DealHandoff Radar is a Jira app that makes that gap visible.'),
    dict(ch=0, card=('Reads by default. Writes only after you confirm.', ['It never accepts or closes a deal or a handoff.', 'Humans decide.']),
         say='It reads by default. It writes only after you confirm. And it never accepts or closes a deal or a handoff. People make every decision.'),
    dict(ch=1, image='prod_cc.png', caption='Installed on a Jira Cloud site: Apps > Real Estate Operations Hub',
         say='Install the app on a Jira Cloud site and accept the permissions. Then open Apps, Real Estate Operations Hub. '
             'A deal is just a Jira issue labelled deal, and a handoff is an issue labelled handoff, so there is nothing to import. '
             'This is our Forge demo site, running the production version.'),
    dict(ch=1, card=('No deals yet? Load sample deals.', ['1.  Open the Control Center on an empty site', '2.  Click Load sample deals', '3.  Pick a project and confirm',
                                                          'About 18 fictional issues are created as ordinary Jira issues.']),
         say='On a site with no deals, the Control Center offers a Load sample deals button. You pick a project and confirm, and the app creates about eighteen fictional deals, '
             'handoffs and blockers as ordinary Jira issues. Running it again creates nothing new. We loaded this demo site with the same code, using our seed script.'),
    dict(ch=2, image='cc_stalled.png', caption='Control Center: Stalled Deals, read live from Jira',
         say='This is the Control Center. Everything here is read live from Jira, as the signed-in user, and the green badge says so. '
             'The Stalled Deals tab lists open deals with no update for seven days, or whose closing date has passed. '
             'Each one shows why, who owns it, its handoff status, and a suggested next step.'),
    dict(ch=2, image='cc_pending.png', caption='Control Center: Pending Handoffs, with blockers',
         say='Pending Handoffs lists handoff issues still waiting to be accepted, with the deal they belong to, any blocker, such as these buyer documents, and what to do next.'),
    dict(ch=2, image='cc_workload.png', caption='Control Center: Team Workload from Teamwork Graph (live)',
         say='Team Workload uses Teamwork Graph. This box is labelled Teamwork Graph, live. It is the Jira work assigned to the signed-in user, '
             'fetched through the Teamwork Graph A P I with read-only permissions. If a call fails, the label turns to error and shows the message. We never fall back to made-up data.'),
    dict(ch=3, image='panel_top.png', caption='Deal Intelligence panel on a deal issue',
         callouts=['Status: STALLED', 'Closing date passed 6 days ago', 'Blocker: SCRUM-77', 'Suggested next step shown'],
         say='Open any deal issue and the Deal Intelligence panel shows the same picture in context. This deal is stalled, its closing date passed six days ago, and it is blocked by another issue.'),
    dict(ch=3, image='panel_twg.png', caption='Linked and blocking work, from Teamwork Graph (live)',
         say='Further down, linked and blocking work comes from Teamwork Graph, again labelled live, and lists the blocking issue.'),
    dict(ch=4, image='rovo1.png', caption='Rovo chat, production 4.3.0: "Which deals are stalled right now and why?"',
         say='Now the Real Estate Operations Agent, in Rovo chat on the production install. First question: which deals are stalled right now, and why? '
             'It answers from live Jira data, with the closing date reason, the owner and the handoff status for each deal, and a recommended next step.'),
    dict(ch=4, image='rovo2.png', caption='Rovo chat: risk analysis with linked work from Teamwork Graph',
         say='Second: analyze the risk for one deal, and show its linked or blocking work from Teamwork Graph. The agent returns a high risk level, with the reasons: '
             'the closing date passed, an open blocker, and a handoff still waiting. It lists the linked work from Teamwork Graph. Then it offers to create a follow-up task, and waits for you. '
             'In this recording we did not confirm it, so no write was run.'),
    dict(ch=4, image='rovo3.png', caption='Rovo chat: "Where are our handoff bottlenecks?"',
         say='Third: where are our handoff bottlenecks? The agent shows which owner and which stage hold the most stalled or pending handoffs, and flags a deal that has no owner.'),
    dict(ch=5, card=('Humans decide.', ['7 actions only read or analyze.', '2 actions write: one follow-up task, or one comment.',
                                         'Rovo asks you to confirm first.', 'Never accepts, moves or closes a deal or handoff.']),
         say='Humans decide. The agent has seven actions that only read or analyze, and two that write: create one follow-up task, or add one comment. '
             'Rovo asks you to confirm before either one runs, and the app never accepts, moves or closes a deal or a handoff. '
             'We tested the write actions live on an earlier version. In this recording, none were run.'),
    dict(ch=5, card=('Atlassian products used, and why', ['Jira: the system of record. Deals and handoffs are plain issues.', 'Rovo: the conversation layer, with a custom agent.',
                                                           'Teamwork Graph: assigned work and linked work, read-only, as the user.', 'Forge: hosts it all. Runs as the user, no external calls, no storage.']),
         say='Four Atlassian products do the work. Jira is the system of record: deals and handoffs are plain issues. Rovo is the conversation layer, with a custom agent. '
             'Teamwork Graph supplies assigned work and linked work for the signed-in user, read-only. And Forge hosts it all, running as the user, with no external calls and no storage.'),
    dict(ch=6, card=('Make the handoff gap visible.', ['Missed handoffs show up early.', 'A follow-up takes one confirmation, not a hunt for context.']),
         say='The impact is simple. Missed handoffs become visible early, and a follow-up takes one confirmation instead of a hunt for context. '
             'We make no claim about time or money saved.'),
    dict(ch=6, card=('DealHandoff Radar', ['See the gap. Let a human close it.', 'Built on Atlassian Forge, with Jira, Rovo and Teamwork Graph.']), foot=DISCLOSURE,
         say='DealHandoff Radar. See the gap, then let a human close it.'),
]


def font(path, size):
    return ImageFont.truetype(path, size)


def wrap(draw, text, fnt, max_w):
    """Splits text into lines that fit inside max_w pixels."""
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


def chapter_bar(draw, active):
    """Draws the chapter bar along the bottom edge with the current chapter lit."""
    y0, h = H - 64, 64
    draw.rectangle([0, y0, W, H], fill=(6, 16, 32))
    seg = W / len(CHAPTERS)
    f = font(FONT_R, 24)
    fb = font(FONT_B, 24)
    for i, name in enumerate(CHAPTERS):
        x = i * seg
        on = i == active
        draw.rectangle([x + 6, y0, x + seg - 6, y0 + 6], fill=BLUE if on else (40, 56, 84))
        fnt = fb if on else f
        tw = draw.textlength(name, font=fnt)
        draw.text((x + (seg - tw) / 2, y0 + 20), name, font=fnt, fill=WHITE if on else GREY)


def render_slide(i, s):
    """Draws slide number i to a PNG and returns its path."""
    img = Image.new('RGB', (W, H), NAVY)
    d = ImageDraw.Draw(img)
    # Header: product name on the left, current chapter on the right.
    d.text((60, 36), 'DealHandoff Radar', font=font(FONT_B, 34), fill=WHITE)
    d.text((W - 60 - d.textlength(CHAPTERS[s['ch']], font=font(FONT_R, 30)), 40), CHAPTERS[s['ch']], font=font(FONT_R, 30), fill=BLUE)

    if 'card' in s:
        title, lines = s['card']
        ft = font(FONT_B, 76)
        y = 250
        for ln in wrap(d, title, ft, W - 240):
            tw = d.textlength(ln, font=ft)
            d.text(((W - tw) / 2, y), ln, font=ft, fill=WHITE)
            y += 96
        y += 40
        fl = font(FONT_R, 44)
        for ln in lines:
            for sub in wrap(d, ln, fl, W - 360):
                tw = d.textlength(sub, font=fl)
                d.text(((W - tw) / 2, y), sub, font=fl, fill=(205, 214, 228))
                y += 62
            y += 14
    else:
        shot = Image.open(os.path.join(SHOTS, s['image'])).convert('RGB')
        callouts = s.get('callouts')
        box_w = 1120 if callouts else 1800
        box_h = 790
        scale = min(box_w / shot.width, box_h / shot.height)
        nw, nh = int(shot.width * scale), int(shot.height * scale)
        shot = shot.resize((nw, nh), Image.LANCZOS)
        x = 60 if callouts else (W - nw) // 2
        y = 110 + (box_h - nh) // 2
        d.rectangle([x - 6, y - 6, x + nw + 6, y + nh + 6], fill=PANEL)
        img.paste(shot, (x, y))
        if callouts:
            fx = font(FONT_B, 46)
            cy = 260
            for c in callouts:
                d.rectangle([1250, cy + 6, 1262, cy + 52], fill=GREEN)
                for sub in wrap(d, c, fx, 560):
                    d.text((1285, cy), sub, font=fx, fill=WHITE)
                    cy += 58
                cy += 40
        cap = s['caption']
        fc = font(FONT_R, 36)
        tw = d.textlength(cap, font=fc)
        d.text(((W - tw) / 2, H - 64 - 70), cap, font=fc, fill=WHITE)

    if s.get('foot'):
        ff = font(FONT_R, 30)
        tw = d.textlength(s['foot'], font=ff)
        d.text(((W - tw) / 2, H - 64 - 70), s['foot'], font=ff, fill=AMBER)
    chapter_bar(d, s['ch'])
    path = os.path.join(CLIPS, f'slide_{i:02d}.png')
    img.save(path)
    return path


async def narrate_all():
    """Generates one mp3 per slide (skips files that already exist)."""
    import edge_tts
    for i, s in enumerate(SLIDES):
        out = os.path.join(AUDIO, f'slide_{i:02d}.mp3')
        if os.path.exists(out):
            continue
        await edge_tts.Communicate(s['say'], VOICE, rate='-4%').save(out)


def probe_seconds(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr)
        sys.exit(1)


def main():
    asyncio.run(narrate_all())
    clips = []
    total = 0.0
    for i, s in enumerate(SLIDES):
        png = render_slide(i, s)
        mp3 = os.path.join(AUDIO, f'slide_{i:02d}.mp3')
        # A short lead-in and tail of silence around each narration keeps the pace calm.
        dur = probe_seconds(mp3) + 0.9
        frames = int(dur * FPS)
        clip = os.path.join(CLIPS, f'clip_{i:02d}.mp4')
        # Slow zoom from 1.00 to 1.04. The still is upscaled 2x first so the zoom stays smooth.
        vf = (f"scale={W*2}:{H*2},zoompan=z='1+0.04*on/{frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={FPS},format=yuv420p")
        run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-i', png, '-i', mp3,
             '-filter_complex', f"[0:v]{vf}[v];[1:a]adelay=400|400,apad=pad_dur=1[a]",
             '-map', '[v]', '-map', '[a]', '-t', f'{dur:.2f}', '-r', str(FPS),
             '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', clip])
        clips.append(clip)
        total += dur
        print(f'slide {i:02d}  {dur:5.1f}s  (total {total:5.1f}s)')
    lst = os.path.join(CLIPS, 'list.txt')
    with open(lst, 'w', encoding='utf-8') as f:
        for c in clips:
            f.write("file '" + c.replace('\\', '/') + "'\n")
    final = os.path.join(OUT, 'DealHandoff_Radar_demo_v5.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', final])
    print('wrote', final, f'{probe_seconds(final):.1f}s')


if __name__ == '__main__':
    main()
