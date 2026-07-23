# Bili Overdrive HD 解锁画质

未登录访问 [bilibili.com](https://www.bilibili.com) 时，网页播放器把画质锁在 **480P**，更高画质标着「登录即享 / 大会员」。这个 Tampermonkey 用户脚本借 B 站官方的 `try_look`「试看」接口，在播放器初始化前把 **1080P** 的流喂进去 —— **不登录也能看最高 1080P**。

A Tampermonkey userscript that unlocks **up to 1080P on Bilibili while logged out** (anonymous playback is otherwise capped at 480P). It uses Bilibili's own `try_look` preview endpoint to inject the 1080P streams into the player before it initialises.

> 灵感来自 Greasyfork 上的 [Bilibili - 在未登录的情况下自动并无限试用最高画质](https://greasyfork.org/scripts/467511)（原脚本依赖播放器的「试用」机制，该入口已被 B 站移除而失效）。本脚本是改走官方 `try_look` 接口、重新实现的版本。
>
> Inspired by the Greasyfork userscript [Bilibili - 在未登录的情况下自动并无限试用最高画质](https://greasyfork.org/scripts/467511), which relied on the player's now-removed "trial" mechanism and stopped working. This is a re-implementation built on the official `try_look` endpoint instead.

## 功能 Features

- **未登录最高 1080P**：把原本锁死的 `480P` 提升到 `1080P`（qn 80）。
- **原生菜单真正可选**：画质菜单里任意分辨率都能选 —— **480P/360P 即时切换**，**720P/1080P 记住选择并「无感刷新 + 原位续播」** 切过去（未登录播放器禁止中途向上切,这是唯一可靠路径）。1080P/720P 的「登录即享」角标会改成「试看」。
- **自动锁最高**：每次加载自动选可用的最高画质（上限 1080P），并记忆你的偏好。
- **已登录自动停用**：检测到 `DedeUserID` 即不介入 —— 登录用户本就有 1080P，不打扰。
- **不依赖播放器内部命名**：只依赖 B 站一个稳定的后端参数（`try_look`）与服务端注入的播放信息，比「劫持播放器试用计时」那类做法稳得多。

## 适用页面 Scope

- 普通视频：`https://www.bilibili.com/video/*`
- 番剧：`https://www.bilibili.com/bangumi/play/*`（见下方「边界」）
- 活动 / 拜年祭：`https://www.bilibili.com/festival/*`
- 播放列表：`https://www.bilibili.com/list/*`

## 安装 Install

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（或 Violentmonkey）。
2. 打开 [`bili-overdrive-hd.user.js`](https://github.com/ChrAlpha/bili-overdrive-hd/raw/main/bili-overdrive-hd.user.js) 链接，脚本管理器会提示安装；或在 Tampermonkey 里「新建脚本」并粘贴文件内容。
3. **未登录**打开任意 B 站视频页，画质即被提升到最高（成功时画面顶部会有「已解锁 1080P」提示）。

## 工作原理 How it works

未登录画质被**两层**限制：

1. **后端**：未登录默认只下发 480P。但 B 站官方的 **`try_look=1`「试看」参数**，会让同一个未登录、无 Cookie 的请求拿到**真实的 1080P DASH 流**。（`try_look` 只到 1080P；1080P+/60、4K、HDR、杜比仍需登录 + 大会员，是真·后端墙。）
2. **前端**：未登录播放器**不会主动请求 / 切到**高于 480P 的画质，`requestQuality(80)` 直接空转；而且旧的「试用最高画质」入口已被移除 —— 所以早期那批「试用劫持」脚本集体失效。

脚本的做法是绕过这两层：第一份播放信息是服务端渲染进页面的 `window.__playinfo__`。脚本在 `@run-at document-start` 时机给它装一个 setter；当 B 站写入那份（被限到 480P 的）对象时，脚本用一次**同步** `try_look=1` 请求换回 1080P 的流，**在播放器读取之前**替换进去，并把起始清晰度设为目标值。于是播放器是从 1080P **初始化**的 —— 绕过了「未登录不能向上切」的前端门槛。

站内同标签页换集 / 播放列表跳转（没有新的 SSR 播放信息）由 `fetch` / `XHR` 钩子做响应替换兜底。脚本自己的请求走**未签名**的 `/x/player/playurl`，因此完全不碰 WBI 签名。

The logged-out cap is enforced at two layers — the backend defaults to 480P, and the player won't request or switch *up* past 480P (the old trial UI is gone, which is why trial-hijack scripts broke). Bilibili's own `try_look=1` preview parameter makes the *same* anonymous request return real 1080P streams. At `document-start` the script hooks the SSR `window.__playinfo__`: when Bilibili assigns the 480P-capped object, it does one **synchronous** `try_look=1` request, swaps the 1080P streams in *before the player reads it*, and sets the starting quality — so the player *initialises* at 1080P, sidestepping the switch-up gate. In-place SPA navigation is covered by a `fetch`/`XHR` response-replacement fallback. Our own requests hit the unsigned `/x/player/playurl`, so WBI signing is never involved.

## 自定义 Customize

打开脚本顶部的 `CONFIG` 对象即可调整：

```js
const CONFIG = {
  maxQn: 80,   // 画质上限。80 = 1080P。try_look 拿不到更高，调高也没用。
  storeNs: 'biliOverdriveHd',
  toast: true, // 成功时是否显示「已解锁 1080P」提示
  debug: false,
};
```

## 边界 Limits

- **天花板是 1080P（qn 80）**。1080P+ / 1080P60 / 4K / HDR / 杜比仍需登录 + 大会员，任何前端手段都拿不到真实地址 —— 脚本不画饼。
- **720P/1080P 靠刷新切换**：未登录播放器把「中途向上切」硬限制在 480P（qn 32），720P/1080P 拦在客户端、连 `player.reload()` 都会被重新钳住 —— 门槛封在闭包里够不到。唯一可靠的杠杆是 document-start 的初始化。所以脚本对 720P/1080P 改用「刷新页面 + `?t=` 原位续播」来切（≈1–2 秒，画面会闪一下）；480P/360P 则即时切换。
- **番剧**走另一套 pgc 接口，部分番剧为大会员 / 区域限定，`try_look` 取不到流时脚本会**安静地不介入**、保持原状。

## 说明 Notes

- 仅作个人学习与无障碍使用。该路径是 B 站给未登录用户的官方「试看」能力；请遵守 Bilibili 的服务条款。
- 若某视频源本身就没有 1080P（如老视频），自然只能到其最高分辨率，这不是脚本问题。

## License

MIT — see [LICENSE](./LICENSE).
