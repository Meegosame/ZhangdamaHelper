# 张大妈助手（ZhangdamaHelper）

一个用于 [什么值得买](https://www.smzdm.com/) 的油猴（Tampermonkey）脚本：**屏蔽 AI 文章**、加一个「旧版社区好文」入口、顺手清掉几个广告位。

## 为什么写这个

- 新版 UI 是真的不好看。好多页面开头先怼一张大号占位图。 信息密度被稀释得厉害，每次都要多滑那两下。
- 最烦的是强推 AI。 本来有些号天天发 AI 水文就够烦了，好在还能手动拉黑；结果现在官方自己下场发 AI 文，署名「张大妈」，都不让拉黑。
- 顺便还发现了有一些旧页面（比如原来的社区好文）还没改，只是隐藏了入口。

## 效果预览

> 每张图左边是原页面，右边是装上脚本之后；红圈是手动标的重点。

**首页：整屏轮播广告消失，进来直接是内容**

![首页广告位屏蔽前后对比](docs/images/home-banner.png)

**好价频道：列表上方的排行榜 / 专区 / 优惠券推广位被清掉**

![好价频道推广位屏蔽前后对比](docs/images/haojia-promo.png)

**左侧导航：多出一个「旧版社区好文」入口，直达老版文章列表**

![旧版社区好文入口](docs/images/legacy-entry.png)

## 安装

1. 给浏览器装 [Tampermonkey](https://www.tampermonkey.net/) 扩展。
2. 点这里安装脚本：[ZhangdamaHelper.user.js](https://raw.githubusercontent.com/Meegosame/ZhangdamaHelper/main/ZhangdamaHelper.user.js)
3. Tampermonkey 弹出安装页，点「安装」。

> 脚本已配置 `@updateURL` / `@downloadURL`，仓库更新版本后扩展会自动检查更新，不用手动重装。

## 功能

### 1. 屏蔽 AI 文章

默认屏蔽作者为「张大妈」的文章：

- **列表页**（首页瀑布流、好价、精选、社区等）：卡片整块隐藏、**不留空白**，列表自动回流。
- **榜单页**（如 `/top/`）：格子保留位置、盖一层半透明遮罩，标注「AI 生成内容」，点红色「显示」按钮即可放行这一篇。遮罩是实心挡板，点空白处不会误跳转。
- **详情页**：正文替换为提示卡片，可点「仍然查看这篇文章」。

### 2. 旧版社区好文入口

在左侧导航「好价」下方插入「旧版社区好文」，直达 <https://post.smzdm.com/>，样式与原生条目一致（含窄屏下的字号适配）。

### 3. 屏蔽广告

- 首页瀑布流里的轮播广告卡（`home-banner`）
- 好价页列表上方的推广区（`list-promo`）
- 榜单页顶部的图片广告（`ranking-banner`）

均为整块隐藏、不留占位；只隐藏不删除，关掉开关就能原样恢复。

## 开关

点 Tampermonkey 图标 →「张大妈助手」，三项功能各自独立开关，状态本地保存：

```
☑ 屏蔽 AI 文章（张大妈）：已开启
☑ 显示旧版社区好文入口：已开启
☑ 屏蔽广告：已开启
```

## 自定义

脚本顶部的 `CONFIG` 集中放可调项：

```js
blockedAuthors: ['张大妈'],   // 要屏蔽的作者昵称，可加多个
blockedKeywords: [],          // 昵称包含这些词也屏蔽
maskBadgeText: '显示',        // 榜单遮罩按钮文案
maskBadgeDesc: 'AI 生成内容',
defaultShowLegacyEntry: true, // 是否默认显示旧版入口
legacyEntryLabel: '旧版社区好文',
legacyEntryHref: 'https://post.smzdm.com/',
defaultBlockAds: true,
debug: false,                 // 改 true 可在控制台看命中日志
```

## 说明

- 站点是 Nuxt/Vue 单页应用，脚本会在页面水合完成后插入节点，并用 `MutationObserver` + 兜底轮询应对站内路由切换与组件重渲染。
- 页面改版可能导致选择器失效，此时改 `CONFIG` 或对应选择器即可，不必动主逻辑。
- 仅供个人浏览体验优化，请遵守站点用户协议。

## 支持作者

如果这个脚本帮你少滑了几下、少看几篇 AI 水文，可以请我喝杯咖啡。

| 微信支付 | 支付宝 |
| :---: | :---: |
| ![微信支付收款码](docs/images/donate-wechat.png) | ![支付宝收款码](docs/images/donate-alipay.png) |

## License

[MIT](LICENSE)
