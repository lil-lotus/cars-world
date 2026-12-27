# 🏎️ 寻宝岛 · 黄色赛车 · 三岛世界

<p align="center">
  <i>一款基于 Three.js 的 3D 开放世界网页赛车游戏，融合驾驶、寻宝、战斗与物理交互 🌴✨</i>
</p>

<p align="center">
  <a href="https://github.com/lil-lotus/treasure-island-racing/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License">
  </a>
  <a href="#">
    <img src="https://img.shields.io/badge/Three.js-0.160.0-000000?logo=three.js&logoColor=white" alt="Three.js">
  </a>
  <a href="#">
    <img src="https://img.shields.io/badge/GLSL-5586A4?logo=opengl&logoColor=white" alt="GLSL">
  </a>
  <a href="#">
    <img src="https://img.shields.io/badge/Vanilla_JS-F7DF1E?logo=javascript&logoColor=black" alt="JavaScript">
  </a>
</p>

<p align="center">
  🔗 <b>在线体验：</b> <a href="https://lil-lotus.github.io/cars-world/">👉 点击这里开始驾驶！</a>
</p>

---

## ✨ 关于项目 (About)

**寻宝岛 · 黄色赛车 · 三岛世界** 是一款完全基于原生 Web 技术（HTML + CSS + JavaScript + Three.js）开发的 **3D 开放世界赛车游戏**。

玩家驾驶一辆炫酷的黄色跑车，在三个风格迥异的岛屿之间自由探索。游戏不仅拥有逼真的车辆物理引擎和动态天气/光照系统，还内置了丰富的 AI 生态（警车追逐、坦克战斗、农民种田、消防车灭火），是一个功能极其完整的单页 Web 3D 游戏！

---

## 🌟 核心特性 (Features)

### 🏝️ 广阔的三岛世界
- **寻宝岛**：主岛，拥有基于 FBM 噪声生成的动态山脉、森林、沙滩，以及山顶的致命机关（摆锤、压路机）。
- **城市岛**：繁华都市，包含 20 层螺旋摩天楼、红绿灯路口、菜市场、消防总站、维修站和总务处。
- **农村岛**：田园风光，有农田、农舍、护村总部、派出所，以及推菜车去市场卖菜的农民。
- **跨海交通**：土路桥、石拱桥、带灯光的高速公路斜拉桥，以及动态波浪海面。

### 🏎️ 极致驾驶体验
- **真实物理引擎**：重力、摩擦力、悬挂抖动、碰撞检测、坠落损伤。
- **氮气加速系统**：8 秒燃烧 + 冷却，速度飙升至 250 km/h，伴随尾焰特效和 FOV 变化。
- **车辆损伤与修复**：碰撞、爆炸会造成车身凹陷和掉漆，可随时使用扳手一键修复。
- **专业车灯系统**：近光 / 远光 / 左右转向灯，带真实光晕和地面投影。

### 🤖 智能 AI 与互动生态
- **警车追逐**：撞翻摊位或袭击农民会引来警察，甩掉 85 米它们才会放弃；警车会爬摩天楼楼梯追你！
- **坦克战斗**：袭击菜市场会惊动总务处，出动重型坦克，20 发炮弹后自动回维修站。
- **消防响应**：建筑或车辆着火，消防总站会极速出动消防车喷水灭火。
- **护村总部**：自动派工人修复被毁的农舍和农田，恢复市场摊位。
- **城市交通**：30+ 辆 AI 汽车遵守红绿灯规则行驶，20+ 行人沿环岛散步。

### 💥 炫酷特效与寻宝
- **粒子系统**：木头碎片、火花、火焰、水花、番茄汁、爆炸冲击波。
- **金属探测器**：距离宝藏越近信号越强，指针实时指向，挖掘有进度条和金光柱特效。
- **5 个隐藏宝藏**：沙滩宝箱、古树金币、山顶秘宝、礁石之藏、营地遗物。

---

## 🛠️ 技术栈 (Tech Stack)

| 技术 | 说明 |
| :---: | :--- |
| **Three.js 0.160** | 3D 渲染引擎，WebGL 2.0，PBR 材质 |
| **GLSL Shader** | 自定义地形着色器、天空盒、海面波浪、Bloom 泛光 |
| **EffectComposer** | 后处理管线，实现电影级视觉效果 |
| **Vanilla JS** | 纯原生 JavaScript，无框架依赖，极致性能 |
| **CSS3** | 毛玻璃 UI、SVG 速度表、响应式布局、移动端适配 |

---

## 🚀 本地运行 (Getting Started)

### 方式一：VS Code Live Server（推荐）
1. 克隆仓库到本地。
2. 用 VS Code 打开项目文件夹。
3. 安装 **Live Server** 插件。
4. 右键 `index.html` → **"Open with Live Server"**。
5. 浏览器自动打开 `http://localhost:5500`。

### 方式二：Python 快速启动
```bash
# Python 3.x
python -m http.server 8000
```
然后访问 `http://localhost:8000`

> ⚠️ **注意**：由于使用了 ES Module 和 importmap，**不能直接双击 `index.html` 打开**（`file://` 协议会拦截模块加载）。

---

## 🎮 操作说明 (Controls)

### ⌨️ 键盘
| 按键 | 功能 |
| :---: | :--- |
| **W / ↑** | 油门 |
| **S / ↓** | 刹车 / 倒车 |
| **A / ←** | 左转 |
| **D / →** | 右转 |
| **Space** | 砍树 / 氮气加速 |
| **Shift** | 氮气加速 |
| **E** | 挖掘宝藏 |
| **F / G** | 远光灯 / 近光灯 |
| **Q / R** | 左转向 / 右转向 |

### 🖱️ 鼠标
- **左键拖拽**：环顾视角
- **左键点击**：破坏方块 / 互动
- **右键点击**：放置方块

### 📱 手机端
- **左下摇杆**：移动
- **右下拖拽**：视角
- **屏幕按钮**：跳跃、加速、砍树、挖掘、修车、车灯

---

## 📂 项目结构 (Project Structure)

```text
treasure-island-racing/
├── index.html       # 页面结构与 UI 布局
├── style.css        # 所有样式、动画、响应式
├── script.js        # 完整游戏逻辑（地形、物理、AI、特效）
└── README.md        # 项目说明文档
```

---

## 📄 开源协议 (License)

本项目基于 **MIT License** 开源。你可以自由地学习、修改、分发或用于个人/商业项目，**但必须保留原始的版权声明 (© lil-lotus)**。详情请查看 [LICENSE](LICENSE) 文件。

---

<p align="center">
  Made with ❤️, 🏎️ and 🌴 by <b>lil-lotus</b>
  <br>
  <i>≽^⚈⩊⚈^≼ 祝你驾驶愉快，宝藏满满！</i>
</p>
