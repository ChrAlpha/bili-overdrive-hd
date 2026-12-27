# Bili Overdrive HD 解锁画质

未登录访问 [bilibili.com](https://www.bilibili.com) 时，网页播放器把画质锁在 **480P**，更高画质标着「登录即享 / 大会员」。这个 Tampermonkey 用户脚本借 B 站官方的 `try_look`「试看」接口，在播放器初始化前把 **1080P** 的流喂进去 —— **不登录也能看最高 1080P**。

A Tampermonkey userscript that unlocks **up to 1080P on Bilibili while logged out** (anonymous playback is otherwise capped at 480P). It uses Bilibili's own `try_look` preview endpoint to inject the 1080P streams into the player before it initialises.

> 灵感来自 Greasyfork 上的 [Bilibili - 在未登录的情况下自动并无限试用最高画质](https://greasyfork.org/scripts/467511)（原脚本依赖播放器的「试用」机制，该入口已被 B 站移除而失效）。本脚本是改走官方 `try_look` 接口、重新实现的版本。
>
> Inspired by the Greasyfork userscript [Bilibili - 在未登录的情况下自动并无限试用最高画质](https://greasyfork.org/scripts/467511), which relied on the player's now-removed "trial" mechanism and stopped working. This is a re-implementation built on the official `try_look` endpoint instead.

## 功能 Features

- **未登录最高 1080P**：把原本锁死的 `480P` 提升到 `1080P`（qn 80）。
- **原生菜单真正可选**：画质菜单里任意分辨率都能选 —— 360P–1080P 都**原地无刷新切换**，并记住选择；仅当播放器内核接口不可用时，才退回「刷新 + 原位续播」。1080P/720P 的「登录即享」角标会改成「试看」。
- **自动锁最高**：每次加载自动选可用的最高画质（上限 1080P），并记忆你的偏好。
- **持续保持**：换集、播放器重建内核后自动恢复所选画质；同时屏蔽 B 站自带的 30 秒限时「高清试看」，避免到点掉回 360P。
- **已登录自动停用**：检测到 `DedeUserID` 即不介入 —— 登录用户本就有 1080P，不打扰。

## 适用页面 Scope

- 普通视频：`https://www.bilibili.com/video/*`
- 番剧：`https://www.bilibili.com/bangumi/play/*`（目前通常无法解锁，见下方「边界」）
- 活动 / 拜年祭：`https://www.bilibili.com/festival/*`
- 播放列表：`https://www.bilibili.com/list/*`

## 安装 Install

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（或 Violentmonkey）。
2. 打开 [`bili-overdrive-hd.user.js`](https://github.com/ChrAlpha/bili-overdrive-hd/raw/main/bili-overdrive-hd.user.js) 链接，脚本管理器会提示安装；或在 Tampermonkey 里「新建脚本」并粘贴文件内容。
3. **未登录**打开任意 B 站视频页，画质即被提升到最高（成功时画面顶部会有「已解锁 1080P」提示）。

## 工作原理 How it works

未登录画质被**两层**限制：

1. **后端**：未登录默认只下发 480P。但 B 站官方的 **`try_look=1`「试看」参数**，会让同一个未登录、无 Cookie 的请求拿到**真实的 1080P DASH 流**。（`try_look` 只到 1080P；1080P+/60、4K、HDR、杜比仍需登录 + 大会员，是真·后端墙。）
2. **前端**：未登录播放器**固定从 360P 起播**（无视播放信息里的 `quality`），`requestQuality(80)` 会被直接拒绝；它自带的「试看30秒」和自动「高清试看」都会在 30 秒后退回 360P。

所以脚本要做两件事：

- **让播放器拿到 1080P 流**：播放器请求 playurl 时，由 `fetch` / `XHR` 钩子换成 `try_look=1` 的结果；若页面里带有服务端渲染的 `window.__playinfo__`，则在 `@run-at document-start` 装好的 setter 里用一次**同步**请求提前替换。
- **选中并保持它**：流一初始化完成就直接让 DASH 内核切到目标画质（早于首个分片加载，所以开头就是 1080P）；之后若换集或内核重建把画质重置，会自动切回。连续失败会逐步拉长间隔并停止重试，不会和播放器死磕。

脚本自己的请求走**未签名**的 `/x/player/playurl`，因此完全不碰 WBI 签名。

The logged-out cap is enforced at two layers. The backend defaults to 480P, but Bilibili's own `try_look=1` preview parameter makes the *same* anonymous request return real 1080P streams. The player, meanwhile, always *starts* logged-out videos at 360P regardless of `playinfo.quality`, denies `requestQuality(80)`, and ends its own previews after 30 seconds. So the script (1) feeds the player the `try_look` streams, through a `fetch`/`XHR` hook or, when present, the SSR `window.__playinfo__`; and (2) selects 1080P on the DASH kernel as soon as the stream is initialised, then restores it if a new kernel resets it. Retries back off and stop. Our own requests hit the unsigned `/x/player/playurl`, so WBI signing is never involved.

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
- **番剧目前通常无法解锁**：番剧走另一套 pgc 接口。2026-12 从海外 IP 抽测的 6 部番剧，带 `try_look` 也只返回 360P/480P —— 是后端没有下发，此时脚本只会锁到可用的最高档（480P）。
- **登录弹窗不在处理范围**：B 站会在未登录播放约 1 分钟时暂停并弹出登录框（不装脚本也一样），关掉后可继续播放，画质不变。
- **依赖播放器内核接口**：画质切换用到 `player.__core()`，B 站改版后可能需要跟进。

## 说明 Notes

- 仅作个人学习与无障碍使用。该路径是 B 站给未登录用户的官方「试看」能力；请遵守 Bilibili 的服务条款。
- 若某视频源本身就没有 1080P（如老视频），自然只能到其最高分辨率，这不是脚本问题。

## License

MIT — see [LICENSE](./LICENSE).
