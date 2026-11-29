# Audio-track fixture

`youtube-short.json` retains seven URL-free format records from bundled yt-dlp
2026.10.26's public metadata probe of
https://www.youtube.com/shorts/92MjLwVNc3o on 2026-11-29.

The response reported `en-US` original/default (language preference 10), including
Opus `251-20` at 136.745 kb/s, and Tamil `ta`, including `251-19` at 138.195 kb/s.
HLS notes also explicitly called Tamil dubbed-auto. Only track/encoding metadata
is retained; no signed media URLs, cookies, credentials or source media are included.
The fixture title is synthetic. The probe warned about failed n-challenge solving
and potentially missing formats. Metadata does not verify the spoken language.
