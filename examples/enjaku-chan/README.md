# A Promise at Dusk · 灯りの約束

[Watch the 26-second scene with sound](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4) · [日本語](#日本語) · [Lip sync API](../../docs/formats.md#japanese-dialogue)

## Run the scene

From the repository root, run the following command with Node.js. It uses the prebuilt WebGL engine, seven Japanese recordings and the music in this folder. No package install or API key is needed.

```sh
node examples/enjaku-chan/build-avg.mjs
```

Open `out/enjaku-avg.html` in a WebGL2 browser. You can move this one file anywhere and play it offline.

Prefer Python? Run `python -m http.server 8765 --bind 127.0.0.1` from the repository root and open [the English scene](http://127.0.0.1:8765/examples/enjaku-chan/avg.html) or [the Japanese scene](http://127.0.0.1:8765/examples/enjaku-chan/avg.html?lang=ja).

| Control | What to try |
| --- | --- |
| **Auto** | Let all seven lines play. The music dips under each voice clip and fades at the end. |
| **Play** · **Replay** · **← / →** | Start the first line, repeat it or step through the conversation. |
| **Close-up** | Watch the lips close during the pauses in “ねえ、あの灯り、見える？” |
| **Audio** | Adjust the music, choose a silent preview, use a Japanese system voice or try a recording for the current line. Choose **Enjaku** to restore her voice. |
| **日本語** | Switch to Japanese only. Choose **English** to show both languages again. |

## 日本語

リポジトリのルートで `node examples/enjaku-chan/build-avg.mjs` を実行し、生成された `out/enjaku-avg.html` をブラウザーで開きます。このファイルだけでオフライン再生できます。画面右上の「日本語」で表示を切り替えてください。

「自動」で全 7 行を通して再生できます。「アップ」に切り替え、2 行目の「ねえ、あの灯り、見える？」で、声の切れ目に合わせて口が閉じる様子をご覧ください。「音声」で BGM の音量を調整したり、選んだセリフに手持ちの録音を合わせたりできます。

## How the scene works

The [script](avg.js) pairs each line with a kana reading, an expression, a gesture and the times of pauses between phrases. The player estimates vowel shapes within each phrase and uses the voice track alone to detect silence. Changing the music level has no effect on lip movement. Custom recordings stay in the browser until you reload.

| Media | Source |
| --- | --- |
| [Enjaku](rig.json) | Suzatei · [Artwork notice](LICENSE.md) |
| [Japanese dialogue](voice) | Fish Audio Drama 3 · Enjaku (custom Japanese voice) |
| [Lanterns at Dusk](lanterns-at-dusk.mp3) | Google Lyria 4 · instrumental |
