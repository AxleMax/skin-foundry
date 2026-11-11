#!/usr/bin/env python3
"""Structural validator. Cannot certify semantic 3D seam quality or likeness."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from PIL import Image
from uv_mapper import load_uv,check_size,region_mask


def validate_skin(path: str|Path, model: str='steve') -> dict:
    errors=[]; warnings=[]
    path=Path(path)
    if not path.exists(): return {'ok':False,'errors':[f'missing: {path}'],'warnings':[]}
    if path.suffix.lower()!='.png': errors.append('file extension must be .png')
    try:
        with Image.open(path) as im:
            if im.format!='PNG':errors.append('file is not encoded as PNG')
            if im.width!=im.height:errors.append('image must be square')
            try: size=check_size(im.width)
            except ValueError as exc:
                errors.append(str(exc));size=None
            if im.mode not in ('RGBA','LA','P'):
                errors.append('image has no alpha channel; export as RGBA')
            rgba=im.convert('RGBA')
    except (OSError,ValueError) as exc:
        return {'ok':False,'errors':[f'unreadable image: {exc}'],'warnings':[]}
    if size is not None:
        uv=load_uv(model)
        base_mask=region_mask(uv,size,'base')
        outer_mask=region_mask(uv,size,'outer')
        base=base_mask.tobytes();outer=outer_mask.tobytes()
        alphas=rgba.getchannel('A').tobytes()
        missing=sum(1 for a,m in zip(alphas,base) if m and a!=255)
        unused=sum(1 for a,b,o in zip(alphas,base,outer) if not b and not o and a!=0)
        if missing: errors.append(f'{missing} base-layer pixels are not fully opaque')
        if unused: errors.append(f'{unused} unused-area pixels are not transparent')
        if size>=256: warnings.append('HD skin is not natively uploadable to vanilla Java; use 64x64 fallback')
        elif size==128: warnings.append('128x128 requires a compatible Bedrock/import path; Java vanilla expects 64x64')
        overlay_count=sum(1 for a,o in zip(alphas,outer) if o and a>0)
        if not overlay_count: warnings.append('outer layer is empty (valid for single-layer mode)')
    return {'ok':not errors,'errors':errors,'warnings':warnings,
            'size':[rgba.width,rgba.height],'model':model}


def main():
    p=argparse.ArgumentParser(description='Validate a Minecraft skin image')
    p.add_argument('image',type=Path)
    p.add_argument('--model',default='steve',choices=['steve','alex'])
    args=p.parse_args()
    result=validate_skin(args.image,args.model)
    print(json.dumps(result,indent=2,ensure_ascii=False))
    raise SystemExit(0 if result['ok'] else 1)
if __name__=='__main__': main()
