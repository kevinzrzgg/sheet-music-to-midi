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
- 2026-12-08 · Sign-in and payments are live (2026-12-08): header renders AccountArea with Sign in with Google (data-shipsite-google-login), every paid plan card carries data-shipsite-checkout → /api/pay/checkout?plan=<tier>; the earli — why: Owner connected Google sign-in and the payment platform and asked the repair to switch selling on; preview checkout verified 302 to Stripe test sessions, all four tiers; contract prices tagged shipsite_tier_id and referenced in wrangler.toml for preview (test) (from run_b9d24e03-fb2)
- 2026-12-07 · Free-first launch: no sign-in or checkout controls anywhere (header account area removed; paid plans show disabled "Coming soon" buttons; pricing.json ctas carry no checkout entries). Later change turns sign-in and payme — why: Build check's free_first_entry_points rule blocks release while any Sign in / data-shipsite-checkout control exists; free use needs no account and stays on the visitor's device. (from run_4d24780d-ea9)
- 2026-12-07 · 收费保留但识别全部在访客浏览器内跑（WASM OMR，Audiveris 系）；免费层 3 页/月含完整 MIDI+MusicXML 下载、无注册无水印；付费卖量/批量/曲库（Pro $6、Studio $15、首月 $1）。站点视觉：谱纸底 #f4f2eb + 云杉绿 #0e5a48 整幅工具色带，Bitter/Public Sans，签名是工具自绘的谱线结果与谱号 mark。 — why: 业主上一轮反馈「保留收费，换实现方式」；免云通道把免费层边际成本降为零，免费完整下载是对 Songscription（免费只 30 秒预览、下载全付费）和 Soundslice（免费 2 页/月且导出付费）的 must_beat（T1/T8/T10）。 (from run_649f0b86-58f-design)

## Open issues
- 2026-12-11 · QA keeps finding: route-1:jtbd-e2e-failed:convert:smt-convert:sample:sample-page:acceptance_failed:smt-convert:sample-page: assert-attr "[data-tool-output]": nothing on the page matches it — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_c24868a7-eb1-infra-qa)
- 2026-12-08 · QA keeps finding: site-outcome:checkout-plan-limits: GET /api/pay/plan gives a signed-out visitor limits null: it answers every caller with the limits of their own plan (the free one too), from the same numbers the Worke — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_cd40103a-1b6-infra-qa)
- 2026-12-08 · QA keeps finding: site-outcome:payment-webhook-unsigned: POST /api/pay/webhook accepted (200) a checkout.session.completed event in stripe's webhook shape whose signature is not the provider's: anyone could grant themsel — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a33c6ec3-f1e-infra-qa)
- 2026-12-08 · QA keeps finding: site-outcome:checkout-sign-in-first: a signed-out visitor who presses buy is taken to checkout.stripe.com without signing in (at https://checkout.stripe.com/g/pay/cs_test_a0Du4dYodyCv53pLVWBLrFuPnkDqbEr — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a33c6ec3-f1e-infra-qa)
- 2026-12-08 · QA keeps finding: site-outcome:checkout-manage-missing: the site sells a subscription and its pricing page offers no way to manage or cancel it, on the page or in its menus (a control marked data-shipsite-billing-portal  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a33c6ec3-f1e-infra-qa)

## Lessons
- 2026-12-10 · QA's post-launch findings are numbered (1, 2, …), not A-ids: recheck_item and record_fix reject them, so their evidence goes in the finish summary. lib/events.ts must send the beacon with a Blob type (text/plain) or the  — why: This repair lost several rounds discovering both; the build check passed with the evidence only in the summary. (from run_fefc5fec-3a3)
- 2026-12-08 · Preview has no Stripe webhook signing secret on purpose: /api/pay/webhook answers 400 to everything unsigned there. The signing secret lives only on the production Worker and is paired with the live webhook registered at — why: No webhook may be registered at a preview address and the secret's value is not in a repair run's shell: an earlier repair piped an empty value to the dev Worker as STRIPE_WEBHOOK_SECRET, which reads as missing anyway. QA twice flagged unsigned webhooks being  (from run_cd40103a-1b6)
- 2026-12-07 · This site sets exactly five type sizes: 15, 16 (brand lockup only), 17, 26, 40 — display 40 justified by dialect.displayFloorBoost 1.35, typeScale declared 1.5 (the validator's taste band is 1.12–1.5). Do not reintroduce — why: Run 649f0b86 collapsed sizes after a review named font drift; the re-plan run's check flagged 2.4 outside the band and the render counted 7 sizes before this collapse. (from run_574de74b-003-design)
- 2026-12-07 · smt-convert tool_specs acceptance must not declare an idle/empty-given case: a file-only OMR tool has no bytes to embed for an idle moment, and check_design rejects it; the platform adds its own fixture case for the file — why: First check_design of run 2026-12 (design re-plan) rejected idle-asks-for-input; removing it passed clean, matching the earlier bach-chorale amendment lesson. (from run_574de74b-003-design)
- 2026-12-07 · A build-check "tool-sample-failing" on a platform-added case uploading an audio .wav into this site's smt-file sheet-music input is expected (OMR cannot read audio): the sample was amended to the tool's own bach-chorale  — why: Cost a build-check round in run 2026-12-09 repair; the amendment cleared it. (from run_1ec2d813-c1f)
- 2026-12-07 · Fresh QA smoke D1s seed only from db/schema.sql, not migrations/ — keep db/schema.sql the idempotent merge of every migration or /api routes 500 with "no such table" and the tool press fails. backend-manifest.json must c — why: Each cost a build-check round this run: tool-sample failed on missing shipsite_events table, backend floor failed on undefined backendMode, and port conflicts blocked local verification. (from run_86324d8c-505)
- 2026-12-07 · Playback position must follow wall time (performance.now anchored at schedule, pause/resume/seek via pausedAccum), not ac.currentTime — headless/no-audio-device contexts run the AC clock at a different rate, jumping the  — why: verify_live's "playback moves" check failed twice before this fix; both fixes are in lib/smtm-engine.ts and ConverterTool.tsx. (from run_f678fbda-70e)
- 2026-12-07 · 首屏 render 的类型是 11 种字号，评审只认 5 档；本站已把字号坍缩规则写进 visual_recipe.css 顶部注释（13/15/17/26/40）。手机端 390px 下 .brand 会折三行——已写死 .brand{font-size:16px;white-space:nowrap} + svg 24px + .nav 收紧 padding。 — why: render 1 实测发现：字号漂移和 390 页头折行是本次评审点名项；该页头修复只进了契约（渲染次数用尽未再画图验证），下一轮建站/QA 需按此规则核对手机页头。 (from run_649f0b86-58f-design)
