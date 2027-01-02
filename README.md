# Cinematic Studio

A web app for making cinematics out of a script, pictures, voices, music and sound.

It is at the beginning: cinematics can be created, renamed and opened, and are saved by themselves. Pictures (JPG, PNG or WebP) can be uploaded and put into shots, on a computer and on a phone. On a computer, sound files (MP3, WAV, M4A or OGG) can be uploaded as voices, music, ambience and effects, replaced and removed on the timeline, and all play together with the picture. On a computer, shots and chapters can be added, named, moved, resized and removed there. The script can be written there too, beside the picture or in the middle. The invented sample can only be played and read. On a phone, a cinematic opens as its script, which can be written there from an empty page. An AI assistant that speaks MCP can write and edit stories in words, and put pictures and sounds from its chat into them, at `/api/mcp`. The agreed look is described in [issue #1](https://github.com/navickumarius-novelist/Cinematic-Studio/issues/1).

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Then open http://localhost:5173. What is created there stays on this computer, in `.wrangler`.

## Check it

```
npm run check
npm test
npm run build
```
