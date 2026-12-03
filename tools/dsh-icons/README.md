# tools/dsh-icons — DSH 内置图标全集与预览

一个工作区级工具：**从已安装的 DSH 里提取内置图标集**（名字、档位、画布尺寸、可直接复用的 SVG 源码、官方与工作区谁在用），
生成一份可 diff 的快照和一个能直接打开的预览页。目的很单纯：

- 开发新插件要选图标时，**不用再从压缩后的前端产物里现抠**；
- 不确定选哪个时，打开预览页按真实尺寸、真实配色挑；
- DSH 升级后，一条命令就能知道图标集变了没有、我们在用的图标还在不在。

> 只读已安装的 DSH（`node_modules/@deepseek-ai/dsh`），不写入、不修改 DSH 任何文件。

## 快速开始

```bash
cd ~/Documents/dsh-plugins

# 1) 重新提取并生成产物（DSH 升/降级后跑这个）
node tools/dsh-icons/build.js

# 2) 漂移检查：快照是否还对得上当前安装？工作区插件用的图标是否都还在？
node tools/dsh-icons/check.js        # 退出码 0 = 无漂移，1 = 有漂移

# 3) 打开预览页挑图标（点击卡片复制图标名，/ 聚焦搜索，Esc 清空）
open tools/dsh-icons/preview.html

# 4) 插件给设置页导航加了图标时，验证补丁的几何（不需要真实 GUI）
node tools/dsh-icons/verify-nav-icon.js --plugin dsh-extra-context --measure
#    固定场景产物在 <os.tmpdir()>/dsh-nav-icon-fixture/index.html，可直接打开目视对照
```

`--measure` 会自己拉起无头 Chrome（默认路径按平台探测：macOS 的 `/Applications/...`、Windows 的
`Program Files` 三处、Linux 的 `/usr/bin/{google-chrome,chromium}`；都找不到才用 `--chrome <路径>` 指定）把固定场景量完，
打印六项 `checks`，任何一项不通过就以非零退出——可以直接当断言用（只收掉它自己按
`--user-data-dir` 拉起的那个 Chrome，不碰你正在用的浏览器）。不带 `--measure` 时只生成页面
（`<os.tmpdir()>/dsh-nav-icon-fixture/index.html`），由你打开目视对照。

指定别的 DSH 安装（例如并行装的另一个版本）：`node tools/dsh-icons/build.js --dsh /path/to/@deepseek-ai/dsh`。
Windows 上 `bash` 解析不到 `dsh` 时也用 `--dsh` 显式给 `@deepseek-ai/dsh` 包根。

## 产物

| 文件 | 说明 |
|---|---|
| `icons.json` | 机器可读快照。`generatedBy / dsh.version / source.asset / source.kind / source.sha1` 记录它是从哪个 DSH 构建、哪种产物形态提取的；`icons[]` 每项含 `name`、`tier`、`canvasSize`、`viewBox`、`keywords`、`usedBy`、`usedByPlugins`、`svg`；`nonIcons[]` 是同一模块导出的非图标成员；`workspace` 记录生成时工作区插件有无取到不存在的成员。 |
| `preview.html` | 自包含预览页（数据内嵌，无 fetch，可直接 `file://` 打开）。搜索（名字/中文关键词/使用方，多词=同时包含）、档位筛选、16/24/32/48px 真实尺寸切换、深浅背景、点击复制图标名。 |
| `build.js` | 提取 + 生成。详见文件头注释。 |
| `check.js` | 漂移检查，可当 CI 用。 |
| `verify-nav-icon.js` | 导航图标补丁的**几何验证固定场景**：真实壳层导航 CSS + 真实插件 bundle + 迷你 React 垫片挂到真 DOM，量出"补丁后"与"壳层原生"是否占同一位置/同一尺寸，并检查样式表是否由插件**自己**注入。产物 `<os.tmpdir()>/dsh-nav-icon-fixture/index.html`；加 `--measure` 自动量完并按 `checks` 决定退出码。 |

`icons.json` 与 `preview.html` **是生成物、要提交**：它们是"当时那份 DSH 构建"的证据，diff 就是升级影响面。
改完 `build.js`（例如补 `keywords`）要重新生成，别手工改这两个文件。

## 什么时候要跑

| 时机 | 跑什么 | 看什么 |
|---|---|---|
| 给插件加了/改了设置页导航图标 | `verify-nav-icon.js --plugin <插件> --measure` | `checks` 全为 true：位置一致、原 svg 被盖住、mask 生效**且 mask 里是自包含图形（不含 `<use>` sprite 引用）**、方块尺寸一致 |
| DSH 升级/降级后 | `check.js` | 有漂移就 `build.js` 重新生成，review `icons.json` 的 diff：**我们在用的图标有没有消失或变形** |
| 给插件选/换图标前 | `open preview.html` | 按真实尺寸与深浅背景确认观感；确认它属于哪一档 |
| 新增插件后 | `check.js` | 「插件 require 了不存在的图标」会直接失败——这类错在浏览器里只表现为图标空白，最难查 |
| 只是改文档 | 不用跑 | — |

## 选图标时的三条硬事实

1. **能 require 到的就是全部。** 图标来自浏览器侧 `@deepseek-ai/dsh-client-ui-primitives`
   的模块导出对象。`0.2.3-alpha.3` 起 primitives 是 `immediately` 动态插件包，产物是包内
   `lib/client.js`；更早的版本静态链接进壳层 `dsh-web-frontend/dist/assets/index-*.js` 的
   `__ModuleLoader__` seed。`build.js` 两种形态都支持（优先动态包，找不到再回退壳层）。
   没进这个导出对象的图标，`require` 回来是 `undefined`，组件会静默渲染成空白——所以选图标必须先在本工具里查到名字。
2. **档位看名字后缀，而命名法换过一次**：`0.1.6` 是数字档位（`IconXxx14`/`IconXxx16`/`IconXxx20`），
   `0.1.7` 换成档位词（`IconXxxOutlineMedium` / `IconXxxOutlineRegular` 等）。同一行里的图标必须同档，
   否则视觉大小不一致（实测过 12×12 vs 5×8 的搭配）。**数字名的图标在 0.1.7 构建里已经不存在**，
   插件里别再写死：用 `iconOf('…Medium','…Regular','…16')` 这种候选链取第一个存在的导出
   （`check.js` 的扫描器认 `iconOf(...)`，只要链上有一个名字存在就算通过）。
   **同一几何的 `…Medium`/`…Regular` 只差 `strokeWidth`（1.3 vs 1.0），而官方按场景混用**：
   设置页导航那一列（`settings-general` 的 `navIcon()`）清一色 `…Medium`，聊天区、侧边栏里
   更多见 `…Regular`（`IconCloseOutlineRegular`、`IconNewChatOutlineRegular`……）。
   **给设置页分区/导航这一列配图标就用 `…Medium`**——它才与紧邻的壳层图标同笔重；
   工作区插件因此统一把 `…Medium` 排在候选链第一位（根 `AGENTS.md` 同一规则）。
   另注意**名字不等于画布**：`IconInspectOutline12` 的 viewBox 是 16×16，`IconRightUpOutline14` 是 8×14。
   预览页对这类图标会多标一个「画布 N」徽章。
3. **`usedBy` 只是语义线索**，说明官方在什么场景用过它（例如 `IconContextInjectionOutlineMedium` 被 `chat` 用于
   「上下文注入」折叠行）。它不是契约，别指望它稳定。

## 给设置页分区配自己的图标

0.2.2-alpha.3 起壳层新增 `settings.section.icon` slot；下面四份实现仍走可逆 DOM 补丁，是为了兼容 alpha.2。补丁必须同时处理旧结构（直接 `svg`）与 alpha.3 结构（`span.navIcon[aria-hidden]` 包装层及内部 svg），否则会出现「自定义图标 + 齿轮」两个：

| 插件 | 实现位置 | 手法 | 样式表注入点 |
|---|---|---|---|
| `dsh-chat-archive-manager` | `client.js` 的 `ArchiveNavIconMarker` | `settings.action` 挂载点 + `MutationObserver` + 原 svg 透明 + `::before` **绝对定位** mask | `apply()` 里（插件级，页面启动即在） |
| `dsh-extra-context` | `client.js` 的「设置页导航图标」分区 | 同上，但 `::before` **参与 flex 布局**而非绝对定位（不写死 `padding-left`，壳层改内边距也不会错位） | `apply()` 里（`installStyles`，插件级 + 引用计数） |
| `dsh-mcp-workbench` | `client.js` 的 `patchSettingsNavIcon` | 同 extra-context（flex 布局） | `apply()` 里（`installStyles`，插件级 + 引用计数） |
| `dsh-local-plugin-manager` | `client.js` 的 `patchSettingsNavIcon` | 同上；图标名走 `iconOf('…Medium','…Regular')` 候选链，本工具按当前构建解析出候选链里第一个真实存在的名字 | `apply()` 里（插件级 + 引用计数） |

> **踩过的坑（一定要看这一行）**：补丁的可见效果取决于**导航渲染那一刻** CSS 在不在，而导航属 `settings.action`／面板的生命周期，比分区组件（`only: active`，点开才渲染）更早更广。
> extra-context 最初把样式注入只放在分区组件里，于是"打开设置页仍显示壳层齿轮、点一下那一行才变对"；归档插件因为样式在 `apply()` 里注入，一直没这个问题。
> **结论：样式归插件（`apply()`）所有，不要交给某个组件**——组件挂在比样式更早/更广的生命周期上（导航补丁、overlay、状态栏…）时，组件级注入必然覆盖不到。注入时按宿主标识认领元素、按引用计数自清理，并在元素存活但文本过期时重写文本。

关键事实（都核对过 `dsh-client-ui-settings-general/lib/client.js`）：

- `settings.section` 的注册选项只有 `id/order/label`，**没有 `icon`**；图标走独立的 `settings.section.icon` slot（0.2.2-alpha.3 起），注册项仍是 list/root/inline；
- 壳层把 fallback 图标包进 `span.navIcon[aria-hidden=true]`（0.2.2-alpha.3），`navIcon(id)` 只白名单若干官方 id（`0.1.7` 里是 `models`/`agent-presets`/`plugins`/`account` 等，
  `archived-sessions` 那一项随该设置页一起被 DSH 删除），其余 id 回落齿轮图标；
- `settings.action` 与 `settings.section` 同属 `sidebar.settings` 的 children 表，随设置面板挂载/卸载——拿它当补丁挂载点，补丁的生命周期就与面板一致；
- data: URI 里的 SVG **必须带 `xmlns`**，否则按 HTML 解析、mask 静默失效（图标整块空白）。
- **0.2.2 起图标是 sprite 壳**：组件 `outerHTML` 只有 `<use href="#dsw-icon-…">`，直接当 mask 会得到一张引用不存在符号的独立文档（图标空白）。必须优先从 primitives 的 `ICON_SYMBOLS` 还原完整 SVG；`verify-nav-icon.js` 的 `maskApplied` 会拦下残留 `<use>` 的 mask。

补丁的**几何正确性**可以用 `verify-nav-icon.js` 离线验证（真实壳层 CSS + 真实 bundle + 真 DOM，量 label 偏移/隐藏方式/mask/样式注入），
该脚本**不替插件注入样式**——"标记打好了但 CSS 还没进文档"正是踩过的坑，代注入会把它掩盖掉；
凡是补丁 + 自己样式表的组合，都要确认样式注入时机是否覆盖"只打开面板、没进分区"的那一刻。
但它只证明"布局等价"，真实设置页的观感仍需用户刷新后目视确认。该脚本会按插件自己的样式表探测补丁契约
（`[data-…]` 标记属性、`var(--…)` mask 变量、用 `display:none` 还是 `opacity:0` 隐藏原 svg），
三者与代码不同源时会直接报错——这类不同源的表现正是"图标没换、也不报错"。

固定场景里的 React 垫片与 ctx 桩按"够跑真实插件"维护，遇到新插件用到的 API 就补上，别让插件为工具让路：

- `createContext` / `useContext` 与 `Provider`（把 ctx/scope 往下传是常见写法，缺了它 bundle 在 factory 阶段就抛错）；
- `ctx.effect(fn)` 会**立即**执行 `fn` 并登记返回的清理函数——少了它，把副作用写在 effect 回调里的插件在场景里什么都不做，
  量出来的失败是场景的错、不是插件的错。

`--label` 必须是该分区在导航里的**精确菜单名**：补丁按名字精确匹配，传错名字会得到"补丁没生效"的假失败
（`dsh-chat-archive-manager` 的菜单名是「归档管理」，曾用「归档会话」跑出过三条假失败）。

**为什么不做成共享库**：工作区内每个插件都是可独立发布、可单独安装的包（`package.json` + `install.sh` + 发布物清单）。
抽一个共享运行时会让"装单个插件"变成"装整个工作区"，所以这里只共享**知识**（本文档 + 快照），不共享代码。
新插件照抄其中一份实现即可，并把它当成权宜：壳层哪天支持在 slot 选项里声明图标，就该删掉。

## 0.1.7 之后工具改了什么（改脚本前必读）

- **冻结导出对象的定位不能要求 `const/var` 关键字**：0.1.7 里它是逗号声明表的尾项（`…,zj=Object.freeze(Object.defineProperty({…`），旧正则直接找不到对象 → 0 个图标。
- **JSX 运行时别名要探测**：0.1.6 是 `u`/`react_jsx_runtime`，0.1.7 是 `l`；写死别名会让全部图标求值失败（`render: l is not defined`）。
- **图标定义引用的兄弟符号要一起内联**：0.1.7 把图标拆成「导出包装器 + 基础组件 + 路径常量」（`Sx=e=>l.jsx(F5,{...e})`），只求值包装器拿不到几何；`build.js` 现在按工作队列把引用到的定义内联/求值，`serializeSvg` 也会继续展开函数类型的节点。
- **漂移扫描要认能力取用**：解构（`const { IconX } = require(...)`）与候选链（`iconOf('A','B','C')`）都算；后者只要有一个名字存在就通过，全缺失才报「require 了不存在的图标」。
- **`0.1.7-rc.2` 又坏了两处，都已修**：
  - **求值桩要同时提供 React**：rc.2 新增的 `IconArchiveOffOutline` 在 artwork 里调 `j.useId()`（`j` 是壳层里的 React 别名，与 JSX 工厂 `l` 不是同一个名字），而求值桩原先只有 jsx-runtime → `j is not defined`。现在 `evaluateIconDefinition` 除了 JSX 工厂别名，还会探测 `X.useXxx(` 形式的 hook 别名并一起绑定，`jsxRuntime` 桩补了 `useId`（返回固定串，静态 SVG 必须可复现）。裸 `jsx(`/`jsxs(` 调用也一并认（部分产物不压缩这几个名字）。
  - **序列化必须自己兜住异常**：`serializeSvg` 会继续展开函数组件，等于执行模块内部代码；它原先**不在** try 里，一个图标炸掉就让整个提取以运行期错误结束 —— `check.js` 只会打一句 `j is not defined`，连 drift 都算不出来。现在单个图标失败降级成 `unrenderable`，其余照常产出。
  - **`verify-nav-icon.js` 的清理要等子进程退出**：`stop()` 在 `kill('SIGTERM')` 之后立刻 `rmSync` profile 目录，Chrome 还在落盘时会以 `ENOTEMPTY` 让整轮验证退出 1（与插件无关的假失败）。现在先等 `exit`（超时升 `SIGKILL`）再删，删除本身也带重试。
  - **Chrome 调试地址要按累计缓冲匹配**：`DevTools listening on ws://…` 可能被拆成多个 stderr `data` 事件（Chrome 156 实测），逐 chunk 跑正则永远等不到地址，表现为连续的「Chrome 没有公布调试地址」。现在改为在 `seen.join('')` 上匹配。

## 实现上的坑（已踩过，改脚本前先读）

- **序列化必须保留驼峰 SVG 属性**：`viewBox`、`maskUnits`、`maskContentUnits` 等在 SVG 里就是驼峰，
  一律连字符化会变成无效属性被浏览器忽略；`viewBox` 一丢，图标就失去缩放基准（看起来"偏到左上角"）。
  见 `build.js` 的 `CAMEL_CASE_SVG_ATTRIBUTES`。
- **图标要真求值，不要正则抠 `d=`**：图标是编译后的 JSX 组件，用桩 jsx-runtime 求值再序列化，
  才能正确保留 `mask`/`clipPath`/多 path 的结构；视图里的 mask id 还要按图标加前缀，避免同页撞 id。
- **常量导出会影响图标渲染**：`IconShieldOutline16` 引用同模块的 `SHIELD_OUTLINE_PATH`，
  所以先把非函数的导出求值挂到 `globalThis` 再渲染图标（字符串常量也算，别只匹配标识符开头）。
- **新鲜度检查别写成"字符串是否出现"**：预览页内嵌了整份快照，找某个字符串永远找得到（踩过）。
  `check.js` 现在真的解析内嵌数据再与 `icons.json` 比对。
- **导航补丁的伪装前缀不能写死**：设置面板的类名是构建期哈希（`VOzbGW_`），`verify-nav-icon.js`
  从 CSS 里第一个类名推出前缀再整体替换；取错了会静默丢样式，量出来就变成"图标错位"（踩过）。
- **探测图标名别在组件体里乱匹配 `Icon…`**：`installNavIconPatch` / `navIconReferences` 这类标识符
  都会被误判；只在从 primitives 解构进来的名单里找。**还要认 `iconOf` 的本地别名**：
  `const IconCodeOutline16 = iconOf('IconCodeOutlineMedium', …)` 之后，组件体里只剩 `IconCodeOutline16`，
  而候选链里根本没有这个字符串——插件不再把旧数字档位名写进链里之后，这里就永远判不出图标
  （0.1.7-alpha.2 上实测）。现在先把"别名 → 候选链"记下来，再按候选链取第一个**当前构建里真实存在**
  的名字（与插件运行时 `iconOf` 的行为一致，判出来的才是页面里真会画的那个图标）。
- **图标源码只能走 `build.js` 的提取路径**：`verify-nav-icon.js` 原先自己把模块里的定义串成一个闭包
  （`const 名字 = (定义);`），而压缩产物里 `e=`、`n=`、`t=` 这类局部名遍地都是——既会把 React 内部的
  同名赋值当依赖抓进来，又会与真正的局部名撞声明，0.1.7-alpha.2 上整段源码直接语法错误，
  报出来却是"当前 DSH 构建里没有这些候选图标"（误导性最强的一次）。现在两边共用
  `primitivesModule` + `extractIcons`（每个模块级定义单独求值、互不共享作用域），固定场景只消费
  序列化好的 SVG，挂到 DOM 后再按 `size` 写回显式像素。

## 与工作区其它校验的关系

本工具只关心"DSH 里有什么图标、我们在用什么"。插件自身的契约/兼容线检查仍在各插件的
`npm run check|test|pack:check` 里；DSH 升级后的完整流程见根 `AGENTS.md`「工作区工具」一节。
