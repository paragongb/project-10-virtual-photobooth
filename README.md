# Other Half

A two-person virtual photobooth. One person takes four timed black-and-white photos on the left, then sends a link. The other person sees those poses, takes the right side and chooses **Print strip**. Both can download the finished PNG. Either person can also choose four existing photos.

## Local preview

Use Node.js 22.13 or newer. No package install, API key or separate database service is needed.

```sh
npm run dev
```

Open [the booth](http://127.0.0.1:3000). To try both roles locally, open the invitation in a second browser window on the same computer. Keep the first window open or bookmark its address to see the completed strip.

Run `npm test` to check the session API.

## Share between two devices

Run one instance of the Node server behind a public HTTPS address. Both devices must reach the same server. A static host alone cannot handle the session API. Start the first session on the public address so that its invitation contains that address.

For a container host, build the included Dockerfile, attach a writable persistent volume at `/data`, and route HTTPS traffic to port 3000. For a Docker server with a local HTTPS reverse proxy, use

```sh
docker build -t other-half .
docker run -d --name other-half --restart unless-stopped -p 127.0.0.1:3000:3000 -v booth-data:/data other-half
```

For a Node host, run `npm start` with `HOST=0.0.0.0` and set `DATA_DIR` to the persistent volume. The app respects `PORT`. Defaults outside Docker are 127.0.0.1, port 3000 and `./data`. Allow 2 MiB request bodies and disable caching on `/api/`. For a public installation, configure request limits at the proxy to control storage use.

## Sessions and media

- The browser crops each photo to 560 × 560, converts it to grayscale and encrypts each set of four using AES-GCM. SQLite stores ciphertext. The secret is in the URL fragment. Keep the entire invitation private. Anyone with it can view the photos and complete an open strip.
- An open strip expires in seven days. Completion starts a fresh seven-day period. The server rejects expired sessions immediately and removes expired rows on startup and every ten minutes. Retaking the first half creates a new invitation. Old invitations remain valid until expiry.
- The camera is mirrored. File uploads preserve their original orientation. The booth never requests microphone access.
- The song and lyric cues come from the supplied video. Confirm permission to publish that music before public use, or replace `public/song.mp3` and update the cues in `public/music.js` and the player in `public/index.html`.
- The [sample strip](docs/sample.md) is an original generated preview. DM Sans and Barlow Semi Condensed are served locally with their license files in `public/`.
