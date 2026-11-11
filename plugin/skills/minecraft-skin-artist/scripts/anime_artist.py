"""Modern Japanese anime/chibi Minecraft skin painter.

All positions are local face texels. UV coordinates and atlas construction are
exclusively owned by uv_mapper.py. This is deliberate low-resolution pixel art,
not downscaled illustration or generated UV guessing. Does not import skin_generator.
"""
from __future__ import annotations


def C(p,key,fallback):
    return p.get(key,p[fallback])


def r(a,x0,y0,x1,y1,c):
    a.rect(x0,y0,x1,y1,c)


def px(a,x,y,c):
    r(a,x,y,x+1,y+1,c)


def head(a,layer,face,p,f):
    w,h=a.w,a.h
    hair=p['hair']; dark=p['hair_shadow']; sheen=p['hair_highlight']
    skin=p['skin']; shadow=p['skin_shadow']
    streak=C(p,'streak','trim');streak_dark=C(p,'streak_shadow','trim')
    eyel=C(p,'eye_left','eyes');eyer=C(p,'eye_right','eyes')
    lash=C(p,'lash','brows');blush=C(p,'blush','mouth');star=C(p,'hairpin','accent')
    if layer=='base':
        if face=='front':
            r(a,0,0,8,8,skin)
            # Face outline is shaped by the hair, never by a hard black facial border.
            r(a,0,0,8,2,hair)
            r(a,0,2,2,6,dark)
            r(a,7,2,8,6,dark)
            r(a,1,1,3,3,hair)
            r(a,3,1,5,2,dark)
            r(a,5,1,8,3,hair)
            px(a,2,2,dark)
            px(a,6,3,hair)
            px(a,0,6,hair)
            px(a,7,6,hair)
            # Deliberate chunky highlights, no random scatter or checkerboarding.
            r(a,1,0,4,1,sheen)
            px(a,5,1,sheen)
            px(a,1,2,streak)
            px(a,1,3,streak_dark)
            px(a,1,4,streak)
            # Almond/large anime eyes on the extremely limited 8x8 face.
            # Top eyelashes and individual iris + sclera pixels.
            r(a,2,3,4,4,lash)
            r(a,5,3,7,4,lash)
            px(a,2,4,eyel);px(a,3,4,p['eye_white'])
            px(a,5,4,eyer);px(a,6,4,p['eye_white'])
            px(a,2,5,C(p,'eye_light','eye_white'))
            px(a,5,5,C(p,'eye_light','eye_white'))
            px(a,1,5,blush);px(a,6,5,blush)
            px(a,4,6,p['mouth'])
            px(a,3,7,shadow)
        elif face=='top':
            r(a,0,0,w,h,hair)
            r(a,1,1,5,2,sheen)
            r(a,6,2,8,8,dark)
            r(a,0,5,2,8,dark)
            px(a,3,5,dark)
        elif face=='back':
            r(a,0,0,w,h,hair)
            r(a,0,0,1,h,dark)
            r(a,6,0,8,h,dark)
            r(a,2,1,5,2,sheen)
            r(a,2,5,6,7,dark)
            px(a,3,5,streak_dark)
            r(a,1,7,7,8,dark)
        elif face in ('left','right'):
            r(a,0,0,w,h,hair)
            r(a,0,3,2,7,dark)
            r(a,2,4,7,7,skin)
            r(a,3,5,5,6,shadow)
            r(a,0,7,8,8,dark)
            r(a,2,0,5,1,sheen)
            if face=='right':
                r(a,0,2,1,5,streak_dark)
        else:
            r(a,0,0,w,h,skin)
    else:
        if face=='front':
            # Second layer is transparent except intentional hair silhouette.
            r(a,0,0,3,1,dark)
            r(a,0,1,2,3,hair)
            r(a,0,3,1,7,dark)
            r(a,7,1,8,6,hair)
            r(a,4,0,7,1,hair)
            px(a,2,2,hair)
            # Signature teal streak and a compact recognizable star-shaped pin.
            px(a,0,3,streak)
            px(a,0,4,streak)
            px(a,6,1,star)
            px(a,5,2,star)
            px(a,6,2,star)
            px(a,7,2,star)
            px(a,6,3,star)
        elif face=='top':
            r(a,1,0,5,1,sheen)
            r(a,0,3,1,8,hair)
        elif face=='back':
            r(a,1,1,3,3,sheen)
            r(a,5,2,8,7,dark)
            r(a,1,5,7,8,hair)
            r(a,2,6,5,7,dark)
        elif face=='left':
            r(a,0,0,2,6,dark)
            r(a,2,1,4,3,hair)
            px(a,2,3,streak)
        elif face=='right':
            r(a,6,0,8,7,dark)
            r(a,4,1,6,3,hair)


def body(a,layer,face,p,f):
    t=f.get('theme','techwear')
    top=p['top']; ts=p['top_shadow']; hi=p['top_highlight'];accent=p['accent']
    fabric=C(p,'fabric_light','eye_white'); fabric_dark=C(p,'fabric_shadow','shoes_highlight')
    trim=p['trim'];strap=C(p,'strap','top_shadow');gold=C(p,'gold','accent')
    if layer=='base':
        r(a,0,0,a.w,a.h,ts if face in ('back','left','right','bottom') else top)
        if face=='front':
            if t=='techwear':
                r(a,0,0,2,10,fabric);r(a,6,0,8,10,fabric)
                r(a,1,0,7,1,hi)
                r(a,2,1,6,10,top)
                r(a,2,1,3,4,trim)
                r(a,5,1,6,4,trim)
                r(a,3,0,5,2,ts)
                r(a,0,10,8,12,ts)
                r(a,3,10,5,12,hi)
            elif t=='shrine':
                r(a,0,0,8,12,fabric)
                r(a,2,0,6,4,p['skin'])
                r(a,3,0,5,5,fabric)
                r(a,3,1,4,5,trim)
                r(a,4,1,5,5,accent)
                r(a,0,5,8,12,top)
                r(a,0,6,8,7,hi)
                r(a,3,5,5,10,accent)
                r(a,4,8,5,10,gold)
            elif t=='gothic':
                r(a,1,0,7,3,fabric)
                r(a,2,1,6,5,top)
                r(a,3,2,5,4,accent)
                r(a,0,5,8,10,top)
                r(a,1,6,7,7,hi)
                r(a,2,3,3,10,trim);r(a,5,3,6,10,trim)
                r(a,0,10,8,11,accent)
                r(a,2,11,6,12,fabric)
            elif t=='pilot':
                r(a,0,0,8,12,fabric)
                r(a,0,0,2,10,trim);r(a,6,0,8,10,trim)
                r(a,2,0,6,2,hi)
                r(a,3,2,5,8,trim)
                r(a,2,8,6,10,hi)
                r(a,0,10,8,12,trim)
                r(a,3,4,5,6,accent)
            elif t=='alchemist':
                r(a,0,0,8,12,top)
                r(a,2,0,6,10,fabric)
                r(a,3,0,5,3,accent)
                r(a,0,1,2,9,hi);r(a,6,1,8,9,hi)
                r(a,0,9,8,12,ts)
                r(a,1,8,7,9,strap)
                r(a,4,8,5,10,gold)
        elif face=='back':
            if t=='techwear':
                r(a,0,0,8,10,fabric)
                r(a,1,1,7,8,ts)
                r(a,2,2,6,5,hi)
                r(a,3,4,5,7,top)
                r(a,0,10,8,12,ts)
            elif t=='shrine':
                r(a,0,0,8,6,fabric);r(a,0,6,8,12,top)
                r(a,1,5,7,7,accent)
            elif t=='pilot':
                r(a,0,0,8,12,fabric);r(a,1,2,7,10,trim)
                r(a,2,3,6,7,hi);r(a,3,4,5,6,accent)
            elif t=='alchemist':
                r(a,0,0,8,12,top);r(a,1,1,7,10,hi)
                r(a,3,3,5,7,ts)
                r(a,1,11,7,12,strap)
            else:
                r(a,0,0,8,12,top)
                r(a,2,1,6,4,hi)
                r(a,0,10,8,12,accent)
        elif face in ('left','right'):
            r(a,0,0,a.w,12,fabric if t in ('techwear','pilot') else top)
            r(a,0,10,a.w,12,ts)
            r(a,0,0,1,9,hi)
        elif face=='top':
            r(a,0,0,a.w,a.h,fabric if t in ('techwear','pilot','shrine') else top)
    else:
        if face=='front':
            if t=='techwear':
                # Open oversized jacket and two crossing straps. Avoid noisy stripes.
                r(a,0,2,1,10,fabric_dark)
                r(a,1,2,2,9,fabric)
                r(a,6,2,7,11,fabric)
                r(a,7,2,8,10,fabric_dark)
                r(a,1,1,2,3,trim)
                r(a,6,1,7,3,trim)
                # Bag crossbody silhouette and metal clasp.
                for yy,xx in ((1,2),(2,3),(3,3),(4,4),(5,4),(6,5)):
                    px(a,xx,yy,strap)
                r(a,3,8,7,11,strap)
                r(a,3,8,7,9,hi)
                px(a,6,9,trim)
                # tiny cyan cat glyph on the black shirt, deliberately sparse
                px(a,4,4,trim);px(a,5,4,trim)
                px(a,4,5,trim)
            elif t=='shrine':
                r(a,2,5,6,6,accent)
                r(a,3,6,5,8,strap)
                px(a,4,7,gold)
                r(a,1,10,7,11,hi)
            elif t=='gothic':
                r(a,3,1,5,3,strap)
                px(a,4,2,accent)
                r(a,3,5,5,9,ts)
                r(a,2,7,6,8,accent)
                r(a,1,10,7,11,fabric)
            elif t=='pilot':
                r(a,1,1,2,7,gold);r(a,6,1,7,7,gold)
                r(a,2,9,6,10,gold)
                r(a,3,4,5,5,accent)
            elif t=='alchemist':
                r(a,0,1,2,9,hi);r(a,6,1,8,9,hi)
                r(a,1,2,2,4,gold);r(a,6,2,7,4,gold)
                r(a,1,8,7,9,strap)
                r(a,4,8,5,9,gold)
                r(a,6,9,8,11,trim)
        elif face=='back':
            if t=='techwear':
                r(a,1,0,7,3,hi)
                r(a,2,1,6,3,ts)
                r(a,0,9,8,10,trim)
            elif t in ('shrine','gothic'):
                r(a,2,5,6,7,accent)
            elif t=='alchemist':
                r(a,1,1,7,2,gold)
        elif face in ('left','right'):
            if t in ('techwear','alchemist'):
                r(a,0,9,a.w,10,trim)


def arm(a,layer,face,p,f,part):
    t=f.get('theme','techwear');w,h=a.w,a.h
    light=C(p,'fabric_light','eye_white');dark=C(p,'fabric_shadow','shoes_highlight')
    trim=p['trim'];strap=C(p,'strap','top_shadow')
    if layer=='base':
        if face=='top':
            r(a,0,0,w,h,light if t in ('shrine','pilot','techwear') else p['top'])
        elif face=='bottom':r(a,0,0,w,h,p['skin_shadow'])
        else:
            material=light if t in ('shrine','pilot') else p['top']
            if t=='techwear' and part=='left_arm':material=light
            r(a,0,0,w,h,material)
            if t=='techwear':
                if part=='right_arm':
                    r(a,0,0,w,4,p['top_shadow'])
                    r(a,0,4,w,10,dark)
                    r(a,0,6,w,9,light)
                else:
                    r(a,0,0,w,3,dark)
                    r(a,0,3,w,9,light)
                    r(a,0,9,w,11,dark)
            elif t=='shrine':
                r(a,0,0,w,3,light)
                r(a,0,3,w,9,light)
                r(a,0,9,w,10,p['accent'])
                r(a,0,10,w,11,p['top'])
            elif t=='gothic':
                r(a,0,0,w,3,p['top'])
                r(a,0,3,w,9,p['top_shadow'])
                r(a,0,9,w,11,light)
                r(a,0,10,w,11,p['accent'])
            elif t=='pilot':
                r(a,0,1,w,3,p['trim'])
                r(a,0,8,w,10,p['trim'])
                r(a,0,9,w,10,C(p,'gold','accent'))
            elif t=='alchemist':
                r(a,0,0,w,9,p['top'])
                r(a,0,1,w,3,p['top_highlight'])
                r(a,0,8,w,10,strap)
                r(a,0,10,w,11,dark)
            r(a,0,11,w,12,p['skin'])
            if face in ('left','right','back'):
                r(a,0,1,1,8, dark if t in ('techwear','pilot') else p['top_shadow'])
    else:
        if face=='front':
            if t=='techwear':
                r(a,0,2,w,3,p['trim'] if part=='right_arm' else light)
                r(a,0,9,w,10,strap)
                if part=='left_arm':r(a,0,10,w,11,p['top_shadow']) # smartwatch
            elif t=='shrine':
                r(a,0,8,w,9,p['accent'])
                px(a,1,5,p['accent'])
            elif t=='gothic':
                r(a,0,9,w,10,p['accent'])
            elif t=='pilot':
                r(a,0,2,w,3,C(p,'gold','accent'))
            elif t=='alchemist':
                r(a,0,8,w,9,C(p,'gold','accent'))
        elif face=='back' and t=='techwear':
            r(a,0,9,w,10,p['top_shadow'])


def leg(a,layer,face,p,f,part):
    t=f.get('theme','techwear');w,h=a.w,a.h
    pants=p['pants'];shade=p['pants_shadow'];sho=p['shoes'];light=p['shoes_highlight']
    trim=p['trim'];accent=p['accent'];gold=C(p,'gold','accent')
    if layer=='base':
        r(a,0,0,w,h,pants if face in ('front','left','top') else shade)
        if face=='bottom':
            r(a,0,0,w,h,sho);return
        if face=='top':
            r(a,0,0,w,h,pants);return
        if t=='shrine':
            r(a,0,0,w,8,pants)
            r(a,0,7,w,8,accent)
            r(a,0,8,w,11,C(p,'fabric_light','eye_white'))
            r(a,0,11,w,12,sho)
        elif t=='gothic':
            r(a,0,0,w,6,pants)
            r(a,0,5,w,6,accent)
            r(a,0,6,w,8,C(p,'fabric_light','eye_white'))
            r(a,0,8,w,11,shade)
            r(a,0,11,w,12,sho)
        elif t=='pilot':
            r(a,0,0,w,9,C(p,'fabric_light','eye_white'))
            r(a,0,3,w,4,trim)
            r(a,0,8,w,10,trim)
            r(a,0,9,w,10,gold)
            r(a,0,10,w,12,sho)
        elif t=='alchemist':
            r(a,0,0,w,7,pants)
            r(a,0,6,w,8,shade)
            r(a,0,8,w,12,sho)
            r(a,0,9,w,10,gold)
        else:
            r(a,0,0,w,10,pants)
            r(a,0,10,w,12,sho)
            r(a,0,10,w,11,shade)
        if face=='front':
            if t=='techwear':
                r(a,0,2,w,3,shade)
                r(a,0,5,1,8,shade)
                if part=='right_leg':
                    r(a,1,6,w,7,trim)
                    r(a,1,7,w,8,shade)
                else:
                    r(a,0,6,w,8,shade)
                    px(a,2,7,light)
                r(a,0,10,w,11,light)
            elif t=='shrine':
                r(a,0,1,1,7,shade)
                r(a,3,1,4,7,shade)
            elif t=='gothic':
                r(a,1,1,2,5,p['top_highlight'])
                r(a,0,7,w,8,accent)
            elif t=='pilot':
                r(a,1,1,3,2,trim)
            elif t=='alchemist':
                r(a,0,3,w,4,shade)
                r(a,0,8,w,9,gold)
    else:
        if face=='front':
            if t=='techwear':
                if part=='left_leg':r(a,0,4,w,6,shade)
                else:r(a,1,5,w,6,trim)
            elif t=='shrine':
                r(a,0,0,w,7,pants)
                r(a,0,6,w,7,accent)
            elif t=='gothic':
                r(a,0,0,w,5,pants)
                r(a,0,4,w,5,accent)
            elif t=='alchemist':
                r(a,0,1,w,3,p['top'])
                r(a,0,2,w,3,shade)


def draw(a,part,layer,face,p,f):
    if part=='head':head(a,layer,face,p,f)
    elif part=='body':body(a,layer,face,p,f)
    elif part in ('left_arm','right_arm'):arm(a,layer,face,p,f,part)
    else:leg(a,layer,face,p,f,part)
