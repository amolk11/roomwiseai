# RoomWise AI — Asset Manifest

All 3D models, PBR texture maps, and HDRI environments bundled in `frontend/public/assets/` are documented below with verified provenance, licensing, scale normalization, and optimization details.

> **Total Bundled Payload (`v0.2.0`)**: **11.30 MB** across 15 GLB models, 5 PBR texture maps, 1 HDRI environment map, and 13 rendered catalog thumbnails (`34` local files total).

---

## 1. Furniture & Architectural Models (`frontend/public/assets/models/`)

All models were converted/packed into self-contained binary `.glb` files with WebP-compressed textures (`max 1024×1024`), centered on `X/Z = 0`, and floor-aligned (`minY = 0.000 m`) in canonical meters.

| Asset ID | Local Path | Source URL | Author | License | Orig Size | Opt Size | Dimensions (`W × H × D` m) | Scale & Orientation Correction |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `queen_bed` | `models/queen_bed.glb` | [SweetHome3D BlendSwap](https://www.sweethome3d.com/freeModels.jsp) (`#69291`) | fabbyone (modified by Emmanuel Puybaret / eTeks) | CC-BY 3.0 | 319 KB (ZIP) | 732.3 KB | `1.889 × 0.788 × 2.165` | `0.01×` (cm → m), floor-aligned `minY=0`; warm linen PBR material palette applied at runtime |
| `bedside_table` | `models/bedside_table.glb` | [Poly Haven `side_table_01`](https://polyhaven.com/a/side_table_01) | James Ray Cock | CC0 1.0 | 3 KB glTF + 1K tex | 314.1 KB | `0.550 × 0.450 × 0.551` | Native meter scale, floor-aligned `minY=0`, WebP 1K PBR maps packed |
| `table_lamp` | `models/table_lamp.glb` | [SweetHome3D BlendSwap](https://www.sweethome3d.com/freeModels.jsp) (`#51447`) | bulgakov (shader updates by Emmanuel Puybaret / eTeks) | CC-BY 3.0 | 141 KB (ZIP) | 176.0 KB | `0.305 × 0.409 × 0.305` | `0.01×` (cm → m), floor-aligned `minY=0`; warm emissive shade configured in scene |
| `wardrobe` | `models/wardrobe.glb` | [SweetHome3D BlendSwap](https://www.sweethome3d.com/freeModels.jsp) (`#93840`) | Blend Swap `#93840` Contributor | CC-BY 3.0 | 7 KB (ZIP) | 22.1 KB | `1.735 × 2.080 × 0.600` | `0.01×` (cm → m), floor-aligned `minY=0`; brushed metal & frosted glass panel tuning |
| `study_desk` | `models/study_desk.glb` | [SweetHome3D BlendSwap](https://www.sweethome3d.com/freeModels.jsp) (`#68337`) | hilux | CC-BY 3.0 | 177 KB (ZIP) | 365.8 KB | `1.202 × 0.720 × 0.602` | `0.01×` (cm → m), shifted `minY=0` (orig OBJ Y `-71..+1`) |
| `study_chair` | `models/study_chair.glb` | [Poly Haven `dining_chair_02`](https://polyhaven.com/a/dining_chair_02) | James Ray Cock | CC0 1.0 | 3 KB glTF + 1K tex | 721.5 KB | `0.434 × 0.973 × 0.576` | Native meter scale, floor-aligned `minY=0`, WebP 1K PBR maps packed |
| `accent_armchair` | `models/accent_armchair.glb` | [Poly Haven `modern_arm_chair_01`](https://polyhaven.com/a/modern_arm_chair_01) | Vibrant Nordic | CC0 1.0 | 5 KB glTF + 1K tex | 580.8 KB | `0.820 × 1.023 × 0.987` | Native meter scale, floor-aligned `minY=0`, WebP 1K PBR maps packed |
| `area_rug` | `models/area_rug.glb` | [SweetHome3D Contributions](https://www.sweethome3d.com/freeModels.jsp) | Sweet Home 3D Contributors | Free Art License 1.3 | 44 KB (ZIP) | 37.9 KB | `1.600 × 0.010 × 2.250` | `0.01×` (cm → m), floor-aligned `minY=0`, scaled `[1.22, 1, 1.05]` in layout |
| `curtains` | `models/curtains.glb` | [SweetHome3D Scopia](https://www.sweethome3d.com/freeModels.jsp) | Scopia Virtual Architecture | CC-BY 3.0 | 166 KB (ZIP) | 166.6 KB | `1.115 × 0.966 × 0.050` | `0.01×` (cm → m), floor-aligned `minY=0`; paired left/right drape panels framing window |
| `potted_plant` | `models/potted_plant.glb` | [Poly Haven `potted_plant_01`](https://polyhaven.com/a/potted_plant_01) | Rico Cilliers | CC0 1.0 | 8 KB glTF + 1K tex (176k tris) | 1,682.8 KB (31.7k tris) | `0.587 × 1.350 × 0.634` | Native meter scale, meshoptimizer simplified (`0.18×`) for smooth real-time WebGL |
| `wall_frame` | `models/wall_frame.glb` | [Poly Haven `hanging_picture_frame_01`](https://polyhaven.com/a/hanging_picture_frame_01) | James Ray Cock | CC0 1.0 | 6 KB glTF + 1K tex | 190.3 KB | `0.594 × 0.841 × 0.016` | Native meter scale, protective glass tuned to `opacity=0.12` |
| `books_set` | `models/books_set.glb` | [Poly Haven `book_encyclopedia_set_01`](https://polyhaven.com/a/book_encyclopedia_set_01) | John Malcolm | CC0 1.0 | 54 KB glTF + 1K tex (67k tris) | 1,843.5 KB (29.7k tris) | `0.551 × 0.237 × 0.163` | Native meter scale, meshoptimizer simplified (`0.22×`), placed on desk surface |
| `ceiling_lamp` | `models/ceiling_lamp.glb` | [Poly Haven `modern_ceiling_lamp_01`](https://polyhaven.com/a/modern_ceiling_lamp_01) | James Ray Cock | CC0 1.0 | 6 KB glTF + 1K tex | 288.6 KB | `0.432 × 0.952 × 0.432` | Native meter scale, warm emissive opal globe, ceiling-mounted in Room View |
| `bedroom_door` | `models/bedroom_door.glb` | [SweetHome3D Scopia](https://www.sweethome3d.com/freeModels.jsp) | Scopia Virtual Architecture | CC-BY 3.0 | 29 KB (ZIP) | 68.0 KB | `0.960 × 2.100 × 0.175` | `0.01×` (cm → m), aligned to South doorway cutout |
| `bedroom_window` | `models/bedroom_window.glb` | [SweetHome3D Scopia](https://www.sweethome3d.com/freeModels.jsp) | Scopia Virtual Architecture | CC-BY 3.0 | 11 KB (ZIP) | 39.2 KB | `1.100 × 1.300 × 0.313` | `0.01×` (cm → m), physical transparent glass material, scaled to North window cutout |

---

## 2. PBR Material Textures (`frontend/public/assets/textures/`)

| Texture ID | Surface | Local Path | Source URL | Author(s) | License | Maps Included (`1K JPG`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `plank_flooring_02` | Oak bedroom floor (`1.98 × 1.98 m` physical tile) | `textures/plank_flooring_02/` | [Poly Haven `plank_flooring_02`](https://polyhaven.com/a/plank_flooring_02) | Dario Barresi, Dimitrios Savva | CC0 1.0 | `Diffuse.jpg` (651.9 KB), `nor_gl.jpg` (514.8 KB), `Rough.jpg` (332.7 KB) |
| `white_plaster_02` | Matte plaster interior walls | `textures/white_plaster_02/` | [Poly Haven `white_plaster_02`](https://polyhaven.com/a/white_plaster_02) | Rob Tuytel | CC0 1.0 | `nor_gl.jpg` (637.0 KB), `Rough.jpg` (289.0 KB) |

---

## 3. Environment Maps / HDRI (`frontend/public/assets/hdri/`)

| HDRI ID | Purpose | Local Path | Source URL | Author | License | Size / Resolution |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `blinds_1k` | Soft indoor directional window reflection environment | `hdri/blinds_1k.hdr` | [Poly Haven `blinds`](https://polyhaven.com/a/blinds) | Greg Zaal | CC0 1.0 | `1,429.7 KB` (`1K .hdr`) |

---

## 4. Catalog Thumbnails (`frontend/public/assets/thumbnails/`)

All `13` furniture and decor catalog items include locally bundled `320 × 240` PNG studio preview thumbnails (`487.4 KB` total) pre-rendered from the bundled GLB models in Headless Chromium with warm studio key lighting so the Catalog panel loads reliably offline with zero runtime external URL dependencies.

| Asset ID | Thumbnail Path | Size | Derived From Model License |
| :--- | :--- | :---: | :--- |
| `queen_bed` | `thumbnails/queen_bed.png` | 20.1 KB | `queen_bed.glb` (CC-BY 3.0) |
| `bedside_table` | `thumbnails/bedside_table.png` | 88.8 KB | `bedside_table.glb` (CC0 1.0) |
| `wardrobe` | `thumbnails/wardrobe.png` | 30.7 KB | `wardrobe.glb` (CC-BY 3.0) |
| `study_desk` | `thumbnails/study_desk.png` | 30.1 KB | `study_desk.glb` (CC-BY 3.0) |
| `study_chair` | `thumbnails/study_chair.png` | 27.3 KB | `study_chair.glb` (CC0 1.0) |
| `accent_armchair` | `thumbnails/accent_armchair.png` | 53.5 KB | `accent_armchair.glb` (CC0 1.0) |
| `area_rug` | `thumbnails/area_rug.png` | 48.0 KB | `area_rug.glb` (Free Art License 1.3) |
| `potted_plant` | `thumbnails/potted_plant.png` | 27.3 KB | `potted_plant.glb` (CC0 1.0) |
| `table_lamp` | `thumbnails/table_lamp.png` | 24.0 KB | `table_lamp.glb` (CC-BY 3.0) |
| `books_set` | `thumbnails/books_set.png` | 41.0 KB | `books_set.glb` (CC0 1.0) |
| `wall_frame` | `thumbnails/wall_frame.png` | 44.7 KB | `wall_frame.glb` (CC0 1.0) |
| `curtains` | `thumbnails/curtains.png` | 36.5 KB | `curtains.glb` (CC-BY 3.0) |
| `ceiling_lamp` | `thumbnails/ceiling_lamp.png` | 15.4 KB | `ceiling_lamp.glb` (CC0 1.0) |

---

## 5. Attribution Notices

- **Poly Haven Assets** (`side_table_01`, `dining_chair_02`, `modern_arm_chair_01`, `potted_plant_01`, `hanging_picture_frame_01`, `book_encyclopedia_set_01`, `modern_ceiling_lamp_01`, `plank_flooring_02`, `white_plaster_02`, `blinds`): Released under **CC0 1.0 Universal** (public domain).
- **Scopia Virtual Architecture** (`curtains`, `bedroom_door`, `bedroom_window`): Created by Resources.blogscopia / Scopia Virtual Architecture, licensed under **CC-BY 3.0 Unported**.
- **BlendSwap Contributors via Sweet Home 3D**:
  - *Cloud bed* (`queen_bed.glb`): By **fabbyone**, modified by **Emmanuel Puybaret / eTeks**, licensed under **CC-BY 3.0**.
  - *Lamp with stone stand* (`table_lamp.glb`): By **bulgakov**, shader updates by **Emmanuel Puybaret / eTeks**, licensed under **CC-BY 3.0**.
  - *Desk* (`study_desk.glb`): By **hilux** (Blend Swap `#68337`), licensed under **CC-BY 3.0**.
  - *White Wardrobe* (`wardrobe.glb`): Blend Swap `#93840` contributor, licensed under **CC-BY 3.0**.
- **Sweet Home 3D Contributors** (`area_rug.glb`): Licensed under **Free Art License 1.3 (FAL)**.
