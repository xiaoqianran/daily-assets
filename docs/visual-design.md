# Daily Assets 视觉设计：想象的收藏室

以真实作品构成每日展览，不采用管理后台式卡片或通用模板。墨绿、象牙白、铜金构成画册视觉系统。标题字体为自托管 Cormorant Garamond（OFL-1.1），中文使用系统衬线字体，正文保持系统无衬线字体。

## 开源源码调研

| 项目（版本） | 阅读位置 | 吸收的原则 |
| --- | --- | --- |
| [ImageExpansionTypography](https://github.com/codrops/ImageExpansionTypography/tree/0d61479) | css/base.css、js/effect-1/expandImageEffect.js | 图像与大字成为构图主体，而非附属装饰 |
| [ScrollBasedLayoutAnimations](https://github.com/codrops/ScrollBasedLayoutAnimations/tree/729029a) | css/base.css、js/index.js | 非对称视觉节奏、强调作品的视觉权重 |
| [ContentLayoutTransition](https://github.com/codrops/ContentLayoutTransition/tree/ef96cdc) | src/js/slideshow.js、src/js/index.js | 从收藏进入单件作品的连续浏览 |
| [Hugo Gallery](https://github.com/nicokaiser/hugo-theme-gallery/tree/748df10) | assets/js/gallery.js、layouts/partials/album-card.html | 封面、宽高比与按需加载 |
| [PhotoSwipe](https://github.com/dimsemenov/PhotoSwipe/tree/cd41cb5) | src/js/keyboard.js | 键盘操作、焦点与退出 |
| [Tranquilo](https://github.com/tranquilo-art/tranquilo-app/tree/f9519b6) | css/tokens.css、css/components/tranquilo-lightbox.css | 艺术品优先的观赏环境（AGPL，仅参考设计思想） |

独立实现 Vue/CSS 布局及原生 dialog，不复制上述项目的代码、图片或字体，不引入 GSAP、Lenis、WebGL 或额外运行时服务。

## 交互

- 每日展览封面可主动切换，不自动轮播；无素材时显示空白展览标识。
- 主题采用非对称编辑式布局；作品视图使用较密集且完整展示图片的网格。
- 详情以单件作品为主，旁边展示创作手记、提示词及参考图。支持上一件、下一件、记录选择、方向键、Esc；视频原生控制按键优先。
- 小屏切换为单栏观赏；尊重减少动态效果设置和系统颜色偏好。
- 保留 HF Bucket、Workers 媒体代理、日期筛选、分页与原件链接。不改动归档数据格式。

## Cinematic × Celestial

本轮替代墨绿画册方案：全幅真实作品、深空蓝与银白、电影式遮光层、默认深色主题，同时保留浅色切换。使用 Space Grotesk 自托管字体与已有 Cormorant Garamond。临时参考 Anthropic frontend-design (e4bb5d9)、Impeccable (89dd7ea)、Design Taste (df736db)、UI UX Pro Max (8dcc92c) 的设计文档，不安装第三方 Skill 或执行其下载器。保留 Vue 原生交互与媒体代理。
