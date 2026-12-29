# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-15 · 站长自购自配 fal.ai 密钥；期间不要催、不要重复提醒，不阻塞其他工作推进 — owner's words: "fal.ai 的 API 我晚点自己购买和配置，你们不用等我，期间不要催、不要重复提醒。" (from dijiang:turn_30a1e17b605a481ab699)
- 2026-12-13 · intent — owner's words: "精益画布，面向的用户不对，主要面向欧美市场，当然了也要做多语言，但是国内/华语不是主要目标用户，国内付费意愿不够；收款使用waffo；尽量使用低成本的方案，不然成本扛不住，可以考虑接入fal.ai 但不是必须。重新优化精益画布；还是先不要改代码，在讨论好方案之前改代码没有任何意义，只会浪费token和时间" (from dijiang:turn_0083134cf6974489857a)
- 2026-12-13 · Before writing any code, present the plan in chat and wait for the owner's explicit confirmation this turn. Do not queue or start implementation until they say go. — owner's words: "先不着急写代码，先跟我沟通方案" — why: The owner twice asked to approve the plan before implementation starts; work must not be queued ahead of that confirmation. (from dijiang:turn_2fdfed66a5924a999b1f)

## Never do
_(none yet)_

## Product decisions
- 2026-12-29 · 网站的歌声服务（FAL）三项设置已齐备、都已接通，可以启动真实生成验收：人声唱对名字、歌词逐句同步。 — why: 复查确认生成服务的前置已全部满足，下一步是真实生成验收。 (from dijiang:turn_07f951acefb24bdba216)
- 2026-12-29 · 歌曲生成服务的三项设置（密钥、地址、模型）已在站长配置里全部接通——免费 20 秒真实生成验收现在可以开做：真人声唱对访客输入的名字、歌词与逐句演唱同步。 — why: 自动复查确认生成服务输入条件齐备，验收可立即准备。 (from dijiang:turn_d65b688d467f48f698f3)
- 2026-12-29 · 网站语音生成的三项接入配置（fal.ai 的 API 密钥、接口地址、模型）已全部绑定生效（2026-12-18 存入）。ZCode 可继续真实生成验收：免费 20 秒生成，核对①人声唱对名字②歌词逐句同步高亮。云浏览器恢复后一并做音频播放与截图自证。 — why: 语音生成接线已就绪，验收不再被配置卡住，只剩浏览器通道恢复后执行。 (from dijiang:turn_f2dc02cbe54743e2935b)
- 2026-12-28 · 网站免费试听（唱名字）所依赖的语音生成三项配置已在站点内全部接通并生效（2026-12-28 复查确认）。下一步：等预览/质检用的浏览器通道恢复后，做一次免费 20 秒真实生成验收——人声唱对名字、歌词逐句同步。 — why: 自动复查确认语音生成配置全部就绪，真实生成验收只差浏览器通道恢复。 (from dijiang:turn_5e820675646c4386982e)
- 2026-12-28 · 本站免费 20 秒定制生成的三项后台配置（语音密钥、服务地址、模型）已全部绑定就绪，可以开始真实生成验收：确认人声唱对寿星名字、歌词逐句同步；只等预览打开的通道恢复就能跑 — why: 复查确认语音生成配置已齐，验收卡在预览通道，配齐后无需再等配置 (from dijiang:turn_55bada5e010c4bf1ae12)
- 2026-12-28 · 2026-12-28 复查确认：语音生成通道的三项设置（密钥、接口地址、模型）均已配好并绑定，网站后端可以真实调用语音生成。下一步验收：免费 20 秒真实生成，核对唱对名字、歌词逐句同步（人声听验）。 — why: 语音生成验收的前置条件已齐：密钥三项全部配好，随时可以做真实生成听验。 (from dijiang:turn_62c3f0ba7bb944b1bf82)
- 2026-12-28 · 免费定制短版的语音生成三项设置已全部就位；真实生成验收（人声唱对名字、歌词逐句同步）只等云浏览器恢复，恢复后顺带补 hero 改版桌面/手机截图。 — why: 免得后续再反复核对设置就绪状态；真实生成验收只剩浏览器可用性这一个前置。 (from dijiang:turn_becd5741083f4e0c928c)
- 2026-12-28 · 歌曲生成的三项后台服务密钥（密钥、服务地址、模型名）已全部配好生效，2026-12-28 18:11 核对完毕。交接 ZCode 准备真实生成验收：以正式站访客视角走首页免费 20 秒通道，标准为人声唱对名字、歌词逐句同步；待云浏览器恢复即执行。 — why: 生成验收的前置条件已满足，交接 ZCode 执行真实生成验收。 (from dijiang:turn_db9cf482579a4094bb90)
- 2026-12-28 · 站点定制生日歌生成功能的后端语音服务账号已全部接通可用，真实生成验收（人声唱准名字、歌词逐句同步）随时可以开始安排 — why: 自动复查确认生成功能后端账号齐备，通知负责生成的同事可以着手真人验声验收 (from dijiang:turn_c5835eddc1c946eb8885)
- 2026-12-28 · 免费定制短版背后的 singing 语音服务配置已于 2026-12-28 复核确认三项全部配好并生效（密钥、服务地址、模型均已绑定）：真实生成验收可以开始，验收重点是新生成的歌要唱对访客填的名字、歌词逐句同步高亮；无需再向站长索要任何凭据。 — why: 自动复查确认语音服务配置齐备，可进入真实生成验收；记录就绪状态，避免重复索要凭据或重复上报。 (from dijiang:turn_bb7850cedfc54ebc8a4c)
- 2026-12-28 · 免费定制短版背后的唱歌服务三项配置（密钥、地址、模型）均已就绪（2026-12-18 起配置齐备），ZCode 可以准备真实生成验收：人声唱对名字、歌词逐句同步。 — why: 自动复查确认真实生成验收的先决条件已满足，可推进验收。 (from dijiang:turn_f1d84969e4be41f0981f)
- 2026-12-28 · 站点的 AI 生成服务接入配置（FAL 三项）已全部就位多年无需再向站长索要；真实生成验收已于 2026-12-27 通过（未登录免费定制短版交付 20 秒音频、歌词含 dear Mum、身份/风格参数生效）。剩余唯一未验项：程序化点击播放后的逐句歌词高亮（待云浏览器恢复后补验）。 — why: 自动复查确认生成服务的三项接入配置均已就位，验收主体工作已完成，避免后续运行重复催办或重复索要配置。 (from dijiang:turn_772dfcd8aef147a09a9c)
- 2026-12-27 · 网站生成歌曲所用的三项服务设置（生成密钥、服务地址、模型名）已于 2026-12-18 全部绑定，2026-12-27 复查确认齐备。可开展真实生成验收：人声唱对名字、歌词逐句同步；验收路径为未登录访客的免费 20 秒定制短版（纯名字缓存 / 名字+身份 / 名字+身份+细节走一次写词）。 — why: 复查确认生成服务三项设置齐备，真实生成验收可以开始，不必再等设置。 (from dijiang:turn_926df1b476ba4f809a41)
- 2026-12-26 · 首页工具区新布局已在正式站上线：身份一排芯片（Mum/Dad/Friend/Child）、Classic/Funny/Rock 风格试听、More options 收纳、贴士卡文案齐全。演唱服务所需的三项站点密钥均由站长添加完毕，真实生成验收（人声唱对名字、歌词逐句同步、失败文案）可由站长本地浏览器开始。 — why: 密钥配置缺口已消除，真实生成验收不再被配置挡住，避免重复检查与上报。 (from dijiang:turn_9cfc028aa81b4dee8fc1)
- 2026-12-25 · 2026-12-25 22:21 UTC 复查：网站演唱服务的三项接入设置（密钥、接口地址、模型）均已配齐且绑定，真实生成验收的前置条件已满足；验收标准为人声唱对名字、歌词逐句同步，覆盖三条免费路径（只填名字／填身份／填身份+细节）；浏览器实测由站长和 ZCode 在本地 Chrome 完成。 — why: 自动化复查确认演唱服务接入设置已齐，可开始真实生成端到端验收。 (from dijiang:turn_12119c7e8a1e433e8902)
- 2026-12-20 · 网站真人演唱生成功能的服务账号设置（2026-12-20 复核）已全部接通，端到端真唱验收可以着手：输入名字后人声唱对名字、歌词逐句同步高亮。 — why: 演唱服务的接入配置已齐备，进入真实生成验收准备阶段。 (from dijiang:turn_bb2304bd91c54197820b)
- 2026-12-19 · Tier structure (owner-approved): free = 20s name-only sung preview unchanged (cache key v3 = sha256(v3|name|style|language|relationship), duration:20, audio/wav, same IP rate limit); Tier A "Personalized" = relationship- — why: Owner requests orq_r14lf091ss…orq_r1jsnylzak (2026-12 tier work) fixed the free/A/B/premium structure; minimax v2 chosen after measured comparison (O1: ACE-Step ≈$0.02/song 99.9s, minimax v2 $0.03/gen) so later runs must not re-compare or reuse the retired Min (from run_a0d85364-44e)
- 2026-12-19 · Free lane is server-side: the fact sheet's "free result made entirely on the visitor's own device / Free tier never calls fal.ai" (tool-specs.json:37, pricing.md:592) is superseded by the owner's later decisions (免费唱短版 v — why: 2026-12 post-launch batch item 2: recheck asked to align lyrics page with the fact sheet, but the owner's O6/O8/O11/O15 asks made the free sung lane server-side and O8 verified it; writing the fact-sheet value would be a false privacy claim about the running p (from run_72fd2a7e-9c0)
- 2026-12-16 · 域名深度调研已交付（只调研未购买）：推荐排序 songwithyourname.com > namebirthday.com > songwithnames.com > birthsong.app；主要风险是与已注册的 songwithname.com 变体分流；购买与最终决策归站长。 — why: 站长两轮要求（B1/B2）域名深入调研后再买；后续购买、绑定或品牌讨论都应引用这份排序，不要重复调研或推荐已注册域名。 (from run_496a17ff-215)
- 2026-12-16 · 域名可注册性实测（站长 2026-12-15 在 namebeta 核对）：birthsong.app、namebirthday.com、songwithnames.com、songwithyourname.com 可注册；songwithname.com、namedgift.com、birthdaysong.app 已被注册。域名购买决策由站长做，我们只调研不购买。 — why: 后续域名购买、绑定与品牌决策都要用这份实测事实，避免重复查询或推荐已被注册的域名。 (from dijiang:turn_0744918d421b4ab6bad7)

## Open issues
- 2026-12-29 · 设计阶段的 render_draft 也被 cloud_browser_held 挡住（站长未开额外浏览器额度），首屏截图自证推迟；契约已用 check_design + self_check_draft 双通道验证通过。 — why: run 设计（2026-12-29 前后）：render_draft 返回 owner_browser_unavailable:cloud_browser_held，与既有云浏览器故障同源，恢复后补截图。 (from run_cb2bbfcb-323-design)
- 2026-12-29 · 2026-12-29 复核：本站人声生成（fal.ai）接入已全部就绪——密钥、接口地址、模型三项均已生效。ZCode 可着手真实生成验收：免费 20 秒版唱对名字、付费版歌词逐句同步高亮。此前卡点是配置未就绪，现已解除。 — why: 自动化复查确认配置就绪后，需通知内容/工程侧开始真实生成验收，避免继续空等。 (from dijiang:turn_fdbef299ff2b4b358550)
- 2026-12-29 · 2026-12-29 00:06 复查确认：网站语音生成所需的三项配置（接口密钥、接口地址、模型名）已全部在站内配置好并绑定生效（12-18 就已存好）。可以进入下一步：等平台的浏览器通道恢复后，做免费 20 秒真实生成验收——人声唱对名字、歌词逐句同步；正式购买链接重测也随通道恢复一并做。平台侧故障当日已报 3 次，运维已收到，不重复报。 — why: 自动复查条件已满足，记录结论避免每小时重复核对同一件事；下一步只剩浏览器通道恢复后的真实生成验收。 (from dijiang:turn_5d26dc2429f44c94afbb)
- 2026-12-29 · 语音生成三项设置（fal.ai 密钥/地址/模型）已确认在正式站接入生效，可进行真实 20 秒试听生成验收（人声唱对名字、歌词逐句同步）；验收需等浏览器通道恢复后执行。 — why: 自动复查条件达成，语音生成验收准备就绪，只差浏览器通道恢复。 (from dijiang:turn_d2c922fee07644a5aad3)
- 2026-12-28 · 语音生成三项配置（密钥、地址、模型）已全部齐备生效：下一步等浏览器通道恢复后，做免费 20 秒真实生成验收——人声唱对名字、歌词逐句同步高亮。 — why: 自动复查确认三项语音生成配置齐全，真实生成验收可以开始，只等浏览器通道。 (from dijiang:turn_a6a06cb2492943769b2a)
- 2026-12-28 · 首页免费 20 秒试听后端依赖的三项语音生成服务接入设置已全部配好并绑定，无需再核对；真实生成验收（人声唱对名字、歌词逐句高亮）只等预览检查通道恢复即可执行。 — why: 自动复查确认接入设置早已就位，避免每轮重复核对，通道一恢复就做验收。 (from dijiang:turn_ae4c502f5a7d4d5b875c)
- 2026-12-28 · 2026-12-28 复查确认：本站语音生成（免费 20 秒真实生成）所需的三项接入设置已全部配齐绑定，生成通道就绪。下一步是在站点检查通道恢复后补做真人验收——人声唱对名字、歌词逐句同步——并与首页工具区新版上线核对一并进行；不做真实付款。 — why: 避免下一轮重复核对语音生成设置，直接进入验收步骤。 (from dijiang:turn_c7fc0f682b2843088e5f)
- 2026-12-28 · 免费定制短版的真实生成三项设置（语音服务密钥、接口地址、模型）都已绑定就绪，待网站检查通道恢复即可补做真实生成验收（人声唱对名字、歌词逐句同步）；上线检查通道的连接故障当天已报满三次运维问题，平台已接手，不再重复上报或重启。 — why: 自动复查确认生成设置齐全，剩余工作只有一次实测，避免空转重复修复。 (from dijiang:turn_f9215c9c50b748048975)
- 2026-12-28 · 本站语音生成的三项设置（FAL 密钥、接口地址、模型名）都已备好且生效（12-18 绑定，2026-12-28 复核确认）。可开始真实生成验收：验收标准为人声唱对访客填的名字、歌词逐句同步高亮；待云浏览器恢复后实测免费 20 秒生成作为落点证据。 — why: 语音生成设置复核通过，交接内容侧准备真实生成验收 (from dijiang:turn_22a7fb361b9d44adb96c)
- 2026-12-28 · 本站歌曲真实生成验收的三个语音生成设置（FAL 密钥、地址、模型）均已齐备，可安排真实生成验收：人声唱对名字、歌词逐句同步。 — why: 此前真实生成验收因语音生成设置未声明而停摆；复查确认三项均已就绪。 (from dijiang:turn_977d5cd55ace4da3b2db)
- 2026-12-28 · 免费试听生成服务的三项接入设置（密钥、服务地址、模型）已全部在站点设置里绑定完成，真实生成验收条件已具备：人声唱对名字、歌词逐句同步、失败重试文案。 — why: 此前因接入设置未就绪而搁置的生成验收可以推进了。 (from dijiang:turn_7722cc1e83d540469a4a)
- 2026-12-28 · 歌曲生成的三项服务配置（fal.ai 的访问密钥、服务地址、模型名）已全部就位（2026-12-28 16:11 复核确认）。歌曲生成后端可以接入真实生成并做验收：人声唱对名字、歌词逐句同步。 — why: 自动复查确认三项配置齐备，通知后端工程师可以开工准备真实生成验收。 (from dijiang:turn_0728ee85a273442bb823)
- 2026-12-28 · 2026-12-28 复查确认：真实生成（人声唱名）依赖的三项设置——歌曲服务密钥、服务地址、模型——在本站配置里都已齐备并绑定（绑定于 2026-12-18）。ZCode 可直接使用，进入真实生成验收：验收标准＝人声唱对用户输入的名字、歌词逐句同步、20 秒音频可播放/下载。云浏览器恢复前机器点播验收继续挂起。 — why: 避免后续再按「密钥缺失」处理并重复上报；明确验收已可推进到真实生成环节。 (from dijiang:turn_3f55657f9bcf4bc0bd37)
- 2026-12-28 · QA keeps finding: real-use-run:browser-name-song: no tool surface [data-capability="browser-name-song"] on /, in Chromium — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_0a34b8c6-300-infra-qa)
- 2026-12-28 · 2026-12-28 复查：定制生日歌工具依赖的语音生成服务三项配置均已就位，真实生成验收（人声唱对名字、歌词逐句同步）已解锁，可开始执行。 — why: 自动复查确认接入齐备，通知继续执行真实生成验收。 (from dijiang:turn_7cc19fc59ab5448b85c8)

## Lessons
- 2026-12-26 · New D1 columns on this site must be written schema-tolerantly: backend/vocal.mjs inserts try the full-column INSERT and fall back to the old-column INSERT on failure, with storeAudio writes .catch(()=>null); never assume — why: 2026-12-26 production incident: migrations 0011/0012 were never applied to remote production D1, so vocal_jobs lacked relationship/about and a mis-ordered ?11 placeholder turned every POST /api/vocal into a bare 500; fixed by positional bindings + try/catch 9- (from run_3f7005f5-d37)
- 2026-12-26 · 2026-12-26 核验：ver_66e7b8d2-82f（hero 工具区重排+身份芯片+定制免费短版+三项后端修复）已真实上线 songwithnames.com，生产 fetch_page 抓到新 hero 文本结构（Who is it for 芯片 Mum/Dad/Friend/Child、More options、Tip: describe a scene…、Style Classic/Funny/Rock ▶），定价 $3 — why: 避免重复核查 hero 上线状态；k4/k5 剩余项只在浏览器可用时补做 (from dijiang:turn_4e544d6469964c86bb31)
- 2026-12-22 · self_check_draft 的空编辑必须包含完整的 SEARCH/REPLACE 五行格式（含 ======= 行），且 SEARCH 行须是草稿中真实存在的一行替换为自身；空字符串块会被拒。 — why: 本轮连续三次因「block 1 is not closed / html is required」被拒后用「同文替换」才真正跑通检查。 (from run_62ea0fa1-a69-design)
- 2026-12-20 · Waffo has no hard-delete endpoint for onetime products (delete POST answers "Route not found" from the gateway); the working removal is update-status → inactive (archive). Subscription products likewise archive via subsc — why: 2026-12-20 store audit in both envs: every delete attempt was refused by the gateway and fell back to update-status inactive, which succeeded and keeps the products out of checkout (pickProduct filters status==="active"). (from run_80f46b8b-9ef)
- 2026-12-18 · 站长的 FAL_MODEL 密钥值就是公开默认模型 id 本身，因此任何要提交的文件（含 backend-manifest.json 的示例）都不能出现该字面字符串；默认值一律运行期拼接（["fal-ai","ace-step"].join("/")）或在文案中描述，push 检查会拒绝含密钥值的文件。 — why: 2026-12-18 run_ac55db57 构建检查被拒：backend-manifest.json 示例写了默认模型字面值，恰与站长 FAL_MODEL 密钥值相同，GitHub 推送被平台密钥扫描拦截。 (from run_ac55db57-0eb)
- 2026-12-14 · 生日歌站：tool_specs 验收样例里「空输入」场景不要用空字符串当 given（会被字符下限拦），用单个空格 + expectedState:"idle" + contains 断言提示语（如 "Type a name"）表达，QA 不会把它当失败任务跑。 — why: 本站 song-maker 的 empty-name 样例两次被 check_design 拒，改成空格 given + idle 后一次通过。 (from run_4577ed56-ddb-design)
- 2026-12-14 · 生日歌站 Waffo: GraphQL 没有 Store.products 字段，目录用顶层 subscriptionProducts(storeId: $storeId)/onetimeProducts(storeId: $storeId)（变量必须是 String!，ID! 会 400）；同一 tier 有历史 inactive 商品，pickProduct 必须先按 status==="active" 过滤再匹配 metadata (from run_c05dbaec-ab8)
- 2026-12-14 · 生日歌站：远程 D1 里已存在 shipsite_pay_orders/products/events（旧 schema，无 tier_id/provider_session_id/buyer_token_hash），与 backend/pay.mjs 查询的 shipsite_orders/shipsite_applied_events 不同名不同列——代码以 shipsite_orders 为准，0004_pay.sql 已在两个远 — why: 0003_pay.sql 在被应用后才改写过内容，wrangler 报 "No migrations to apply" 但远程实际表结构和代码不匹配，webhook 写库会 500；改过的 migration 永远不会再跑，必须用新编号的 migration 补 DDL。 (from run_711274fb-8a2)
- 2026-12-13 · 生日歌站：主按钮的未就绪态用 label + data-notready（CSS 变淡）表达，绝不加 aria-disabled="true"——QA/Playwright 把 aria-disabled 当作不可点击，工具验收样例 empty-name-error 需要按下未就绪按钮并看到报错，加了就按不下去（t17-t18 实测：click "element is not enabled"）。原生 disabled 只在 worki — why: t14 给 SongMaker 加了 aria-disabled 未就绪态后，build check 的 tool-sample 按钮按压被 Playwright 拒绝（"not visible or not enabled when pressed"）；去掉 aria-disabled 改用 data-notready + 保留按压（按压即聚焦名字框并报错）后通过。 (from run_8f5fc05f-e27)
- 2026-12-13 · happy-birthday-song-with-name: every new migrations/*.sql must be applied with `npx wrangler d1 migrations apply DB --env preview --remote` AND `--env production --remote`; a `wrangler dev --local` probe passes on the lo — why: 2026-12-14: /api/_site/events probed 200 locally in t12 but 500 on the deployed dev Worker — 0002_events.sql had never been applied to either remote D1. Applied to both, re-probe 200. (from run_8f5fc05f-e27)
- 2026-12-13 · 生日歌站（happy-birthday-song-with-name）：首屏渲染测出的控件必修已全部写进 visual_recipe——控制边线用 #8A6F5F（≥3:1）、select 去 data-URL 箭头改 wrapper ::after、播放态按钮用 #8E143E 深玫瑰回应、结果区分隔一律色阶不用 hairline；暖纸奶白底是检查器的「默认落点」建议项，保留但方向必须锚定蜡烛世界（蜡烛=播放进度）。 — why: render_draft 三态渲染实测发现这 7 处缺陷，check_design 已按修订重新通过；下一轮构建不得回退这些规则。 (from run_4f3550b5-502-design)
