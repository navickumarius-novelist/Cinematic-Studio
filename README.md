# Cinematic Studio

A web app for making cinematics out of a script, pictures, voices, music and sound.

It is at the beginning: cinematics can be created, renamed and opened, and are saved by themselves. The editor plays drawn placeholder pictures with no sound; on a computer, shots and chapters can be added, named, moved, resized and removed there. The script can be written there too, beside the picture or in the middle. The invented sample can only be played and read. On a phone, a cinematic opens as its script, which can be written there from an empty page. An AI assistant that speaks MCP can write and edit stories in words at `/api/mcp`. The agreed look is described in [issue #1](https://github.com/navickumarius-novelist/Cinematic-Studio/issues/1).

## Connect an AI assistant

The studio is live at https://cinematic-studio.mn-novelist.workers.dev, behind a sign-in that lets in only its owner. An assistant such as ChatGPT can read and change the stories there, after the owner has signed in for it:

1. In ChatGPT on the web, open https://chatgpt.com/plugins, press the plus and choose **Add custom MCP server**.
2. Give it a name and this address: `https://cinematic-studio.mn-novelist.workers.dev/api/mcp`. If it asks how to sign in, choose OAuth.
3. Create it, and sign in as for the studio. Do not publish it to a workspace.
4. In a new chat, type `@`, choose the connection and say what to write or change.

After a week it asks for the sign-in again. To disconnect, remove the connection in the assistant.

Cloudflare lets only ChatGPT sign in this way. Another assistant first needs its address allowed there; [pull request #41](https://github.com/navickumarius-novelist/Cinematic-Studio/pull/41) has the steps.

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
