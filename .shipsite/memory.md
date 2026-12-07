# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-07 · 收费保留但识别全部在访客浏览器内跑（WASM OMR，Audiveris 系）；免费层 3 页/月含完整 MIDI+MusicXML 下载、无注册无水印；付费卖量/批量/曲库（Pro $6、Studio $15、首月 $1）。站点视觉：谱纸底 #f4f2eb + 云杉绿 #0e5a48 整幅工具色带，Bitter/Public Sans，签名是工具自绘的谱线结果与谱号 mark。 — why: 业主上一轮反馈「保留收费，换实现方式」；免云通道把免费层边际成本降为零，免费完整下载是对 Songscription（免费只 30 秒预览、下载全付费）和 Soundslice（免费 2 页/月且导出付费）的 must_beat（T1/T8/T10）。 (from run_649f0b86-58f-design)

## Open issues
_(none yet)_

## Lessons
- 2026-12-07 · Fresh QA smoke D1s seed only from db/schema.sql, not migrations/ — keep db/schema.sql the idempotent merge of every migration or /api routes 500 with "no such table" and the tool press fails. backend-manifest.json must c — why: Each cost a build-check round this run: tool-sample failed on missing shipsite_events table, backend floor failed on undefined backendMode, and port conflicts blocked local verification. (from run_86324d8c-505)
- 2026-12-07 · Playback position must follow wall time (performance.now anchored at schedule, pause/resume/seek via pausedAccum), not ac.currentTime — headless/no-audio-device contexts run the AC clock at a different rate, jumping the  — why: verify_live's "playback moves" check failed twice before this fix; both fixes are in lib/smtm-engine.ts and ConverterTool.tsx. (from run_f678fbda-70e)
- 2026-12-07 · 首屏 render 的类型是 11 种字号，评审只认 5 档；本站已把字号坍缩规则写进 visual_recipe.css 顶部注释（13/15/17/26/40）。手机端 390px 下 .brand 会折三行——已写死 .brand{font-size:16px;white-space:nowrap} + svg 24px + .nav 收紧 padding。 — why: render 1 实测发现：字号漂移和 390 页头折行是本次评审点名项；该页头修复只进了契约（渲染次数用尽未再画图验证），下一轮建站/QA 需按此规则核对手机页头。 (from run_649f0b86-58f-design)
