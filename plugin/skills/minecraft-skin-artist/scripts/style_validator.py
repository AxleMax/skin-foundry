#!/usr/bin/env python3
"""Sanity checks for the modern-jp-anime-chibi renderer.

Complements structural UV validation. These checks certify color budget and
explicit visual anchors, not artistic quality, true 3D seam appearance, or
similarity to arbitrary references.
"""
from __future__ import annotations
import argparse,json
from pathlib import Path
from PIL import Image
from uv_mapper import load_uv, face_rect
from skin_generator import palette_for

ANIME_STYLES={'anime_chibi','modern_jp_anime_chibi'}
THEMES={'techwear','shrine','gothic','pilot','alchemist'}

def validate_style(atlas:Image.Image, design:dict, model:str='alex', overridden_faces:bool=False)->dict:
    errors=[]; warnings=[]
    if design.get('style','pixel_clean').lower() not in ANIME_STYLES:
        return {'ok':True,'skipped':True,'errors':[],'warnings':['Style check applies to anime_chibi only']}
    p=palette_for(design)
    budget=int(design.get('art_constraints',{}).get('color_budget',36))
    if not 12<=budget<=128: errors.append('art_constraints.color_budget must be between 12 and 128')
    if design.get('features',{}).get('theme','techwear') not in THEMES:
        errors.append('unknown anime theme')
    uv=load_uv(model)
    rgba = atlas.convert('RGBA')
    # Pillow 10 exposes the same pixel sequence through getdata().
    flattened = getattr(rgba, 'get_flattened_data', rgba.getdata)
    opaque_colors = {rgb[:3] for rgb in flattened() if rgb[3] > 0}
    if len(opaque_colors)>budget:
        errors.append(f'color budget exceeded: {len(opaque_colors)} > {budget}')
    if atlas.size!=(64,64) and atlas.size[0]%64:
        errors.append('texture must be multiple of canonical 64')
    if not overridden_faces:
        x,y,w,h=face_rect(uv,'head','base','front',atlas.width)
        s=atlas.width//64
        # Two purposely distinct irises must survive the atlas UV assignment.
        if atlas.getpixel((x+2*s,y+4*s))!=p['eye_left']:
            errors.append('left cyan iris missing from head base face')
        if atlas.getpixel((x+5*s,y+4*s))!=p['eye_right']:
            errors.append('right lavender iris missing from head base face')
        x,y,w,h=face_rect(uv,'head','outer','front',atlas.width)
        if atlas.getpixel((x+0*s,y+3*s))!=p['streak']:
            errors.append('turquoise hair streak missing from head outer face')
        if atlas.getpixel((x+6*s,y+1*s))!=p['hairpin']:
            errors.append('star hairpin missing from head outer face')
    else:
        warnings.append('per-face override supplied: identity anchor pixel checks skipped')
    return {'ok':not errors,'skipped':False,'errors':errors,'warnings':warnings,
            'color_count':len(opaque_colors),'color_budget':budget,
            'identity_anchors_checked':not overridden_faces}

def main():
    ap=argparse.ArgumentParser(description='Check color budget and fixed anime identity anchors')
    ap.add_argument('image',type=Path);ap.add_argument('--design',required=True,type=Path)
    ap.add_argument('--model',default=None,choices=['alex','steve'])
    a=ap.parse_args()
    design=json.loads(a.design.read_text(encoding='utf-8'))
    with Image.open(a.image) as im:atlas=im.convert('RGBA')
    result=validate_style(atlas,design,a.model or design.get('model','alex'))
    print(json.dumps(result,indent=2,ensure_ascii=False))
    raise SystemExit(0 if result['ok'] else 1)
if __name__=='__main__':main()
