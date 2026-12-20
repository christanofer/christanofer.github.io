CHRISTAN CHRISTOFER ASAITHAMBI – PORTFOLIO WEBSITE
===================================================

WHAT'S IN THIS FOLDER
  index.html            The whole site: HTML, CSS and JavaScript in one file.
  assets/video/         Web-compressed versions of your ENS videos (MP4).
  assets/preview/       4-second silent loops that play when someone hovers a video card.
  assets/img/           Thumbnails, the static poster, and your portrait (christan.jpg).
  assets/fonts/         Space Grotesk and Inter fonts (free, Open Font License).
                        (If you see archivo-variable.woff2 in there from an earlier version, you can delete it.)
  assets/cv/            Your CV (Christan-Christofer-Asaithambi-CV.pdf), linked from both Download CV buttons.

  Your original ENS files are untouched. The site only uses the compressed copies here.


RUN IT LOCALLY
  Option 1 (simplest): double-click index.html. It opens in your browser and everything works,
  including the videos.

  Option 2 (closest to a real web server): open a terminal in this folder and run
      python -m http.server 8000
  then go to http://localhost:8000 in your browser.


PUT IT ONLINE (free)
  GitHub Pages: create a repository called  christanofer.github.io , upload everything in this
  folder (index.html at the top level, with the assets folder beside it), and turn on Pages in the
  repository settings. Your site will be at https://christanofer.github.io
  Netlify Drop (app.netlify.com/drop) also works: drag this whole folder onto the page.


CHANGE YOUR PHOTO
  Your portrait is  assets/img/christan.jpg  (900 x 1125 px, used large in About) and
  assets/img/christan-avatar.jpg  (a small square crop of your face, shown round at the top).
  Replace either file with the same name and size. If christan.jpg is missing, the photo areas
  simply disappear and the layout adjusts.


UPDATE YOUR CV
  Replace  assets/cv/Christan-Christofer-Asaithambi-CV.pdf  with the new version, keeping the exact
  same file name. The buttons pick it up automatically.


CHANGE A DATE OR JOB DETAIL
  In index.html, search for the company name (e.g. "Popeyes"). Dates sit in  <p class="when">  lines.


AVAILABILITY TEXT
  Until 1 January 2027 the site says "Available from January 2027" (matching the CV). From then on
  it switches by itself to "Available immediately". Each of these phrases is wrapped in a tag with a
  data-avail="..." attribute: the visible text is the "before" wording, data-avail is the "after".
  To change the switch date, search index.html for "availability:" and edit Date.UTC(2026, 11, 31, 16)
  (that is midnight on 1 Jan 2027 in Singapore; months count from 0).


REPLACE OR ADD A VIDEO OR POSTER
  1. Make a web copy of the video (1080p or smaller, MP4/H.264). For example, with ffmpeg:
       ffmpeg -i "My Video.mp4" -vf scale=540:-2 -c:v libx264 -crf 27 -preset veryfast -c:a aac -b:a 96k -movflags +faststart my-video.mp4
     Use scale=1280:-2 for landscape videos.
  2. Save a still frame as a thumbnail:
       ffmpeg -ss 3 -i "My Video.mp4" -frames:v 1 -vf scale=540:-2 my-video.jpg
  3. Put the files in  assets/video/my-video.mp4  and  assets/img/my-video.jpg
     (optional: a short silent loop in  assets/preview/my-video.mp4  for the hover preview).
  4. In index.html, find the MEDIA list near the bottom (search for "MEDIA LIST") and add a line:
       {id:"my-video", group:"reels", type:"video", ratio:"9/16", dur:30, title:"My video", kind:"Course reel"},
     group can be "reels" (vertical), "films" (landscape), or "posters" (square).
     For an image, use type:"image" and add thumb:"small.jpg", full:"large.jpg", alt:"description".
     If you don't make a hover loop for a video, add  preview:false  to its line so the site doesn't
     look for one.
  To change the big video at the top of Creative Work, search for "FEATURED VIDEO".


ANALYTICS PROJECTS
  The Business data analytics card currently shows an excerpt of your real MySQL practice queries
  (from DEMI.sql, the amazon_orders database). The case study describes that project as In progress.
  When a project is finished:
    1. Save a screenshot as  assets/img/your-dashboard.jpg
    2. Search index.html for "ANALYTICS VISUAL" and follow the comment there to swap the SQL excerpt
       for the screenshot.
    3. Search "Add finished projects here" to update the project list, change its status chip to
       Complete, and add what you found. Only add findings once the analysis is done.


ANIMATION
  The opening (your name and an orange line, then the screen lifts) plays once per browser tab.
  Headlines rise word by word, sections glide in as you scroll, and a thin orange line at the very
  top shows how far down the page you are. Visitors whose device is set to "reduce motion" get
  the same page with no animation.
  To turn the opening off: in index.html, search for "cca-intro" and change  seen=false  to  seen=true .
  To change speeds: search index.html for "MOTION". Each rule there has its duration in seconds.

CHANGE COLOURS OR FONTS
  At the top of index.html, under "DESIGN TOKENS":
    --bg     #151413  page background (charcoal)
    --panel  #1c1b19  cards and panels
    --line   #2f2d2a  hairlines and borders
    --ink    #efece6  main text
    --soft   #cfcac1  body text
    --mute   #a19d95  secondary text
    --acc    #f27a3c  the single warm orange accent
  Fonts: Space Grotesk (headings, set light at weight 400) and Inter (body text),
  stored in assets/fonts so the site works offline.
