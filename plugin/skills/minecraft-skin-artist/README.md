# Minecraft Skin Artist — 可移植的 ChatGPT Skill

一个可以复用的 Minecraft 皮肤制作 Skill，**内置 Steve/Alex UV 坐标**，完全不要求用户上传 UV 模板。

## 包含什么

- 标准 64x64 现代皮肤的 72 个面区域（6 身体部位 × 6 面 × 基础/第二层），分别支持 Steve 和 Alex。
- 64 / 128 / 256 / 512 / 1024 像素的 PNG 输出。
- 用户可只输入角色描述，或附参考图片，交由有视觉能力的 ChatGPT 先抽取可实现的角色特征。
- 可运行的 Python 像素画生成器、面贴图覆盖接口、严格结构校验器、2D 前后面及 UV 预览。
- 无需外部 API 密钥、无需联网；唯一第三方运行依赖 Pillow。

## 快速开始

```bash
python -m pip install -r requirements.txt
python scripts/skin_generator.py \
  --design examples/silver_hair_hoodie.json \
  --out examples/my_skin_128.png \
  --preview examples/my_preview.png
python scripts/skin_validator.py examples/my_skin_128.png --model alex
python -m unittest discover -s tests -v
```

或使用离线关键词演示：

```bash
python scripts/skin_generator.py \
  --prompt '银白色短发、蓝眼睛、黑色连帽卫衣 64x64' \
  --out skin_java.png --preview preview.png
```

**注意**：`--prompt` 是少量中/英文关键词匹配，不是 LLM；在 ChatGPT 中使用时，按 `SKILL.md` 将自然语言和参考图片解析成 design JSON 后调用脚本。这种结构可保证 UV 坐标准确，但不能保证任意复杂参考人物的照片级还原。复杂纹样请用 `--faces-dir` 提供分面绘画，避免让生图模型凭感觉生成整张 atlas。

## 安装

若 ChatGPT 界面支持“添加 Skill / 上传 Skill 包”，上传本 ZIP；否则将压缩包解压到你使用的 Skills 目录，并按该环境的流程注册 `minecraft-skin-artist`。不同客户端的 Skill 安装入口可能不同；这个 ZIP 是可移植的文件包，**创建文件不等于已经在你的账号里启用 Skill**。

## 关于分辨率与兼容性

64×64 是 Java 原版最稳妥的输出；更大尺寸不是所有游戏环境都支持。建议同时保留 64×64 导入版本。PNG 不包含 Steve/Alex 模型元数据，导入时需要选对手臂类型。

## 输出示例

- `examples/silver_hair_hoodie_128.png`：Alex 双层 UV 皮肤 PNG。
- `examples/silver_hair_hoodie_64.png`：Java 原版兼容尺寸。
- `examples/silver_hair_hoodie_preview.png`：透明棋盘格 + 放大 UV + 正反两面平面预览，非 3D 渲染。
- `examples/dark_suit_steve_256.png`、`examples/dark_suit_steve_64.png`：Steve 西装皮肤的 HD + Java 兼容双版本。

## v0.2.0 — 真正执行的日系二次元画风

使用 `style=modern_jp_anime_chibi` 会切换到 `scripts/anime_artist.py`，而不只是写入元数据。根据视觉参考手工设置头发、挑染、异色瞳、发夹和衣料调色板，设置 `features.theme` 为 `techwear / shrine / gothic / pilot / alchemist` 之一，即可生成真实 UV 贴图。

```bash
python scripts/skin_generator.py \
  --design examples/anime_neon_hacker.json \
  --out /tmp/anime_neon_hacker_64.png \
  --preview /tmp/anime_neon_hacker_preview.png
python scripts/skin_validator.py /tmp/anime_neon_hacker_64.png --model alex
python scripts/style_validator.py /tmp/anime_neon_hacker_64.png \
  --design examples/anime_neon_hacker.json --model alex
```

色彩预算和角色标识会接受程序检查；屏幕展示预览必须直接从已生成的 PNG 组合，不得把概念插画伪装成游戏导入文件。注意：8×8 像素头部有天然的风格和细节上限。


## v0.3 real UV skin quality targets

`modern_jp_anime_chibi` uses a second reference-led painting pass (`scripts/premium_artist.py`) to make the 8x8 face, fringe and clothing more deliberate. The 128px HD example paints additional native detail on a 16x16 face. **The 128px format is not a vanilla Java replacement**; always provide 64px for vanilla Java and select Alex (Slim) or Steve (Classic) on import. Compare actual PNGs and front/back renderings to references; a clean UV atlas is not proof of polished art.
