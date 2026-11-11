from __future__ import annotations
import sys
import tempfile
import unittest
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from uv_mapper import load_uv,region_mask,iter_faces,face_rect,check_size,PARTS,LAYERS,FACES
from skin_generator import build_skin,parse_basic_prompt
from skin_validator import validate_skin
from skin_preview import make_flat_avatar

class SkinTests(unittest.TestCase):
    def test_sizes(self):
        for size in (64,128,256,512,1024):
            self.assertEqual(check_size(size),size)
        for size in (0,32,63,65,96,2048):
            with self.assertRaises(ValueError): check_size(size)

    def test_uv_areas_no_overlap(self):
        for model,count in [('steve',3264),('alex',3136)]:
            uv=load_uv(model)
            coords=[(p,ly,f) for p,ly,f,_ in iter_faces(uv)]
            self.assertEqual(len(coords),72)
            # region_mask would raise if any two face rectangles overlapped
            mask=region_mask(uv)
            self.assertEqual(sum(1 for v in mask.tobytes() if v),count)
            base=region_mask(uv,64,'base')
            self.assertEqual(sum(1 for v in base.tobytes() if v),count//2)
            self.assertEqual(face_rect(uv,'head','base','front'),(8,8,8,8))
            self.assertEqual(face_rect(uv,'left_leg','outer','front'),(4,52,4,12))
            self.assertEqual(face_rect(uv,'right_arm','base','front'),
                             (44,20,4 if model=='steve' else 3,12))
            self.assertEqual(face_rect(uv,'right_arm','base','back'),
                             (52 if model=='steve' else 51,20,4 if model=='steve' else 3,12))

    def test_generate_and_validate(self):
        design={'model':'alex','size':128,'layer_mode':'double',
                'palette':{'hair':'#AABBCC'},'features':{'outfit':'suit','eyewear':'glasses'}}
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'skin.png'
            im,uv=build_skin(design)
            self.assertEqual(im.size,(128,128))
            self.assertEqual(im.getpixel((20,20))[3],255) # head base
            self.assertEqual(im.getpixel((120,40))[3],0) # unused upper-right
            im.save(path)
            report=validate_skin(path,'alex')
            self.assertTrue(report['ok'],report)
            avatar=make_flat_avatar(im,uv,'front')
            self.assertEqual(avatar.size,((8+2*3)*2,32*2))

    def test_model_matrix(self):
        for model in ('steve','alex'):
            for size in (64,128,256,512):
                with self.subTest(model=model,size=size):
                    design={'model':model,'size':size,'features':{'outfit':'hoodie'}}
                    atlas,uv=build_skin(design)
                    self.assertEqual(atlas.size,(size,size))
                    with tempfile.TemporaryDirectory() as d:
                        path=Path(d)/'check.png';atlas.save(path)
                        self.assertTrue(validate_skin(path,model)['ok'])

    def test_single_layer(self):
        atlas,uv=build_skin({'layer_mode':'single'})
        self.assertTrue(all(a==0 for a,m in zip(atlas.getchannel('A').tobytes(),
              region_mask(uv,64,'outer').tobytes()) if m))

    def test_invalid_transparency(self):
        im,uv=build_skin({})
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'bad.png'
            im.putpixel((8,8),(0,0,0,0));im.save(p)
            self.assertFalse(validate_skin(p,'steve')['ok'])

    def test_prompt(self):
        d=parse_basic_prompt('银白色短发蓝眼睛，黑色连帽卫衣 256x256 alex')
        self.assertEqual(d['size'],256)
        self.assertEqual(d['model'],'alex')
        self.assertEqual(d['features']['outfit'],'hoodie')

    def test_anime_reference_anchors_and_color_budget(self):
        import json
        from style_validator import validate_style
        design=json.loads((ROOT/'examples/anime_neon_hacker.json').read_text(encoding='utf-8'))
        for model in ('alex','steve'):
            for size in (64,128):
                with self.subTest(model=model,size=size):
                    anime=dict(design,model=model,size=size)
                    atlas,uv=build_skin(anime)
                    report=validate_style(atlas,anime,model)
                    self.assertTrue(report['ok'],report)
                    self.assertLessEqual(report['color_count'],36)
                    with tempfile.TemporaryDirectory() as d:
                        path=Path(d)/'anime.png'
                        atlas.save(path)
                        self.assertTrue(validate_skin(path,model)['ok'])

    def test_anime_theme_variations_are_distinct_real_atlases(self):
        import json
        from style_validator import validate_style
        seen=set()
        for name in ('neon_hacker','sakura_shrine_maiden','gothic_duchess','cosmic_pilot','forest_alchemist'):
            with self.subTest(theme=name):
                design=json.loads((ROOT/'examples'/f'anime_{name}.json').read_text(encoding='utf-8'))
                atlas,uv=build_skin(design)
                seen.add(atlas.tobytes())
                self.assertTrue(validate_style(atlas,design,'alex')['ok'])
        self.assertEqual(len(seen),5)

    def test_style_is_executable_not_metadata(self):
        import json
        design=json.loads((ROOT/'examples/anime_neon_hacker.json').read_text(encoding='utf-8'))
        anime,_=build_skin(design)
        baseline,_=build_skin(dict(design,style='pixel_clean'))
        self.assertNotEqual(anime.tobytes(),baseline.tobytes())
        # Changing identity iris must really modify the face atlas.
        changed=json.loads(json.dumps(design))
        changed['palette']['eye_left']='#FF3300'
        modified,_=build_skin(changed)
        self.assertNotEqual(anime.tobytes(),modified.tobytes())

    def test_anime_color_budget_is_enforced(self):
        import json
        design=json.loads((ROOT/'examples/anime_neon_hacker.json').read_text(encoding='utf-8'))
        design['art_constraints']={'color_budget':12}
        with self.assertRaisesRegex(ValueError,'color budget exceeded'):
            build_skin(design)

if __name__=='__main__':unittest.main()

class PremiumAnimeTests(unittest.TestCase):
    def test_premium_64_and_128_really_differ_from_legacy(self):
        import json
        design=json.loads((ROOT/'examples/anime_neon_hacker.json').read_text(encoding='utf-8'))
        for size in (64,128):
            new,uv=build_skin(dict(design,size=size))
            self.assertEqual(new.size,(size,size))
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'real_skin.png';new.save(p)
                self.assertTrue(validate_skin(p,'alex')['ok'])
            self.assertGreater(len(set(new.get_flattened_data())),20)
        # A 128px output must contain actual 1-pixel design details, not a pure
        # nearest-neighbour enlargement of a 64px atlas.
        native,_=build_skin(dict(design,size=64))
        hd,_=build_skin(dict(design,size=128))
        self.assertNotEqual(native.resize((128,128),Image.Resampling.NEAREST).tobytes(),hd.tobytes())

    def test_premium_face_and_hair_are_painted_not_metadata(self):
        import json
        design=json.loads((ROOT/'examples/anime_neon_hacker.json').read_text(encoding='utf-8'))
        atlas,uv=build_skin(design)
        def cell(part,ly,face,x,y):
            rx,ry,w,h=face_rect(uv,part,ly,face)
            return atlas.getpixel((rx+x,ry+y))
        self.assertEqual(cell('head','base','front',2,4),tuple(bytes.fromhex('3CBFCA'))+(255,))
        self.assertEqual(cell('head','base','front',5,4),tuple(bytes.fromhex('AA81E5'))+(255,))
        self.assertEqual(cell('head','outer','front',6,1),tuple(bytes.fromhex('F8D385'))+(255,))
        # Body hair extension is a genuinely rendered overlay, not a flat logo.
        self.assertEqual(cell('body','outer','front',0,2),tuple(bytes.fromhex('53DFD1'))+(255,))
        self.assertEqual(cell('body','outer','front',7,6),tuple(bytes.fromhex('251D3C'))+(255,))
