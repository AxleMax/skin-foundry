"""Hand-authored pixel-cluster refinement for reference-led anime skins.

Acts *after* anime_artist, on local UV-face painter only: it cannot and does not
modify atlas coordinates. It is deliberately 64-texel-first, with no random
pixels or fake geometry. Transparent head overlay relief + hair trailing to the
front shoulder are intentional block-surface illusions, not separate meshes.
"""
from __future__ import annotations


def R(a,x0,y0,x1,y1,c): a.rect(x0,y0,x1,y1,c)
def P(a,x,y,c): a.rect(x,y,x+1,y+1,c)
def C(p,k,f): return p.get(k,p[f])

def clear(a):
    a.image.paste((0,0,0,0),(0,0,a.image.width,a.image.height))

def head(a,layer,face,p,f):
    hair=p['hair'];dark=p['hair_shadow'];hi=p['hair_highlight'];skin=p['skin']
    highlight=C(p,'eye_light','eye_white'); lash=C(p,'lash','brows')
    turquoise=C(p,'streak','trim');deep=C(p,'streak_shadow','trim')
    if layer=='base':
        if face=='front':
            R(a,0,0,8,8,skin)
            R(a,0,0,8,2,hair)
            R(a,0,1,1,7,dark);R(a,7,1,8,7,dark)
            # Compact tufts, not a flat one-pixel fringe or random dithering.
            R(a,1,1,3,3,hair)
            R(a,3,1,5,2,dark)
            R(a,5,1,7,3,hair)
            P(a,2,2,dark);P(a,5,2,dark)
            R(a,1,0,4,1,hi)
            P(a,4,1,hi)
            # Two 2x2 eyes: upper lash, iris, highlight and lower shine.
            R(a,2,3,4,4,lash);R(a,5,3,7,4,lash)
            P(a,2,4,p['eye_left']);P(a,3,4,p['eye_white'])
            P(a,5,4,p['eye_right']);P(a,6,4,p['eye_white'])
            P(a,2,5,highlight);P(a,5,5,highlight)
            P(a,1,5,C(p,'blush','mouth'));P(a,6,5,C(p,'blush','mouth'))
            P(a,4,6,p['mouth'])
            R(a,3,7,5,8,p['skin_shadow'])
        elif face=='top':
            R(a,0,0,8,8,hair)
            R(a,1,1,4,2,hi);R(a,5,1,7,2,dark)
            R(a,0,5,2,8,dark);R(a,6,4,8,8,dark)
            P(a,3,5,dark)
        elif face=='back':
            R(a,0,0,8,8,hair)
            R(a,0,0,1,8,dark);R(a,7,0,8,8,dark)
            R(a,1,1,3,2,hi);R(a,5,1,7,2,hi)
            R(a,2,5,6,7,dark);R(a,1,7,7,8,dark)
        elif face in ('left','right'):
            R(a,0,0,8,8,hair)
            R(a,1,0,4,1,hi)
            R(a,5,3,7,7,skin)
            R(a,0,4,2,8,dark)
            R(a,2,6,6,8,dark)
            P(a,5,5,p['skin_shadow'])
        else:
            R(a,0,0,8,8,skin)
    else:
        clear(a)
        if face=='front':
            # Layer-two fringe shifts the visible silhouette without inventing mesh.
            R(a,0,0,3,1,hi)
            R(a,0,1,2,3,hair)
            R(a,1,2,2,4,dark)
            P(a,2,2,hair)
            R(a,4,0,7,1,dark)
            R(a,7,0,8,6,hair)
            R(a,0,3,1,7,dark)
            # Fixed hair streak and an economical three-pixel star hint.
            P(a,0,3,turquoise);P(a,0,4,turquoise);P(a,0,5,deep)
            P(a,6,1,C(p,'hairpin','accent'))
            P(a,5,2,C(p,'hairpin','accent'))
            P(a,6,2,C(p,'hairpin','accent'))
            P(a,7,2,C(p,'hairpin','accent'))
        elif face=='top':
            R(a,0,0,3,1,hi);R(a,6,1,8,4,dark)
        elif face=='back':
            R(a,0,1,2,7,dark);R(a,6,1,8,8,dark)
            R(a,1,5,7,8,hair);R(a,2,6,6,7,dark)
            R(a,1,2,3,3,hi)
        elif face=='left':
            R(a,0,0,2,6,dark);R(a,1,1,4,3,hair)
            R(a,0,5,3,8,hair)
            P(a,1,4,deep)
        elif face=='right':
            R(a,6,0,8,8,dark);R(a,4,1,7,3,hair)
            R(a,5,4,8,8,hair)

def body(a,layer,face,p,f):
    theme=f.get('theme','techwear')
    dark=p['top_shadow'];shirt=p['top'];hi=p['top_highlight'];accent=p['accent']
    light=C(p,'fabric_light','eye_white');muted=C(p,'fabric_shadow','shoes_highlight')
    trim=p['trim'];gold=C(p,'gold','accent');strap=C(p,'strap','top_shadow')
    if layer=='base' and face=='front':
        if theme=='techwear':
            R(a,0,0,8,12,shirt)
            R(a,0,0,2,12,light);R(a,6,0,8,12,light)
            R(a,1,1,2,10,muted);R(a,6,1,7,10,muted)
            R(a,2,0,6,2,dark);R(a,3,0,5,1,p['skin_shadow'])
            R(a,0,9,8,12,muted)
            R(a,2,9,6,12,shirt)
            # V-shaped neckline and a subtle purple jacket seam.
            P(a,2,2,accent);P(a,5,2,accent)
            P(a,2,3,hi);P(a,5,3,hi)
            R(a,3,4,5,8,dark)
            # Pixel cat emblem (not a full noisy symbol) centered on chest.
            P(a,3,5,trim);P(a,5,5,trim);R(a,3,6,6,7,trim)
            P(a,4,6,dark)
        elif theme=='shrine':
            R(a,0,0,8,12,light)
            R(a,3,0,5,3,p['skin'])
            R(a,3,2,4,6,p['accent']);R(a,4,2,5,6,muted)
            R(a,0,6,8,12,p['top']);R(a,0,6,8,7,accent)
            R(a,3,7,5,9,gold)
            R(a,1,10,7,11,p['top_highlight'])
        elif theme=='gothic':
            R(a,0,0,8,12,shirt)
            R(a,2,0,6,3,light)
            R(a,3,1,5,2,strap)
            R(a,1,3,7,10,hi)
            R(a,2,3,6,10,shirt)
            R(a,3,4,5,8,dark)
            R(a,1,10,7,11,accent)
            R(a,1,11,7,12,light)
        elif theme=='pilot':
            R(a,0,0,8,12,light)
            R(a,0,0,2,12,trim);R(a,6,0,8,12,trim)
            R(a,1,0,7,2,hi)
            R(a,2,3,6,8,light)
            R(a,3,3,5,8,trim)
            R(a,0,9,8,12,trim)
            R(a,2,10,6,11,gold)
        elif theme=='alchemist':
            R(a,0,0,8,12,shirt)
            R(a,2,1,6,11,light)
            R(a,3,0,5,3,accent)
            R(a,1,2,2,10,hi);R(a,6,2,7,10,hi)
            R(a,0,9,8,12,p['pants_shadow'])
            R(a,2,9,6,10,strap)
            P(a,4,9,gold)
    elif layer=='outer' and face=='front':
        clear(a)
        if theme=='techwear':
            R(a,0,0,2,10,light);R(a,6,0,8,11,light)
            R(a,1,1,2,9,muted);R(a,6,1,7,10,muted)
            P(a,1,3,accent);P(a,6,3,accent)
            # Banded crossbody strap and a bag panel, preserve central cat.
            for x,y in ((5,2),(5,3),(4,4),(4,5),(3,7),(2,8)):
                P(a,x,y,strap)
            R(a,3,9,7,12,strap)
            R(a,3,9,6,10,hi)
            P(a,6,10,trim)
        elif theme=='shrine':
            R(a,0,5,8,6,p['accent']);R(a,3,6,5,9,strap)
            P(a,3,7,gold);P(a,5,7,gold)
        elif theme=='gothic':
            P(a,2,2,accent);P(a,5,2,accent);P(a,3,3,accent);P(a,4,3,gold)
            R(a,2,8,6,9,dark)
            R(a,1,10,7,11,light)
        elif theme=='pilot':
            R(a,1,2,2,8,gold);R(a,6,2,7,8,gold)
            R(a,2,8,6,9,hi);P(a,4,5,accent)
        elif theme=='alchemist':
            R(a,0,0,2,9,p['top_highlight']);R(a,6,0,8,9,p['top_highlight'])
            P(a,1,2,gold);P(a,6,2,gold)
            R(a,1,8,7,9,strap);P(a,4,8,gold)
            R(a,6,10,8,12,trim)
        # The primary 'anime' addition: 2 or 3 long side locks over the coat.
        R(a,0,0,1,5,p['hair_shadow'])
        R(a,1,0,2,2,p['hair'])
        R(a,7,0,8,6,p['hair'])
        P(a,0,2,C(p,'streak','trim'))
        P(a,0,3,C(p,'streak','trim'))
        P(a,7,6,p['hair_shadow'])
    elif layer=='outer' and face in ('left','right'):
        # Maintain old outer garment but extend a neat trailing tuft near collar.
        if theme=='techwear':
            R(a,0,0,2,2,hi)
        if face=='right': R(a,6,0,8,3,p['hair_shadow'])
        else: R(a,0,0,2,3,p['hair'])

def arm(a,layer,face,p,f,part):
    theme=f.get('theme','techwear')
    if face!='front':return
    if layer=='base':
        if theme=='techwear':
            # Compare violet shoulders to grey, oversized reference coat.
            R(a,0,0,a.w,2,p['top_highlight'])
            R(a,0,2,a.w,3,p['accent'])
            if part=='left_arm':
                R(a,0,3,a.w,8,C(p,'fabric_light','eye_white'))
            else:
                R(a,0,3,a.w,8,C(p,'fabric_shadow','shoes_highlight'))
            R(a,0,9,a.w,11,p['top_shadow'])
            R(a,0,11,a.w,12,p['skin'])
        elif theme=='shrine':
            R(a,0,0,a.w,3,C(p,'fabric_light','eye_white'))
            R(a,0,6,a.w,9,C(p,'fabric_light','eye_white'))
            P(a,1,6,p['accent'])
        elif theme=='gothic':
            R(a,0,0,a.w,2,p['top_highlight'])
            R(a,0,9,a.w,11,C(p,'fabric_light','eye_white'))
        elif theme=='pilot':
            R(a,0,0,a.w,2,p['trim'])
            R(a,0,2,a.w,3,C(p,'gold','accent'))
        elif theme=='alchemist':
            R(a,0,0,a.w,3,p['top_highlight'])
            R(a,0,4,a.w,8,p['top'])
    else:
        if theme=='techwear':
            R(a,0,2,a.w,3,p['accent'])
            R(a,0,9,a.w,10,p['trim'] if part=='left_arm' else p['top_shadow'])
        elif theme=='shrine':
            P(a,1,5,p['accent'])
        elif theme=='gothic':
            R(a,0,9,a.w,10,p['accent'])
        elif theme=='alchemist':
            R(a,0,7,a.w,8,C(p,'gold','accent'))

def leg(a,layer,face,p,f,part):
    if face!='front':return
    theme=f.get('theme','techwear')
    if theme=='techwear' and layer=='base':
        R(a,0,0,a.w,10,p['pants'])
        R(a,0,0,a.w,1,p['pants_shadow'])
        if part=='right_leg':
            R(a,0,4,a.w,5,p['top_highlight'])
            P(a,1,7,p['trim'])
        else:
            R(a,0,3,a.w,4,p['pants_shadow'])
            R(a,0,7,a.w,8,p['accent'])
        R(a,0,10,a.w,12,p['shoes'])
        R(a,0,10,a.w,11,p['shoes_highlight'])
    elif theme=='gothic' and layer=='outer':
        R(a,0,0,a.w,3,p['top'])
        R(a,0,3,a.w,4,p['accent'])
        R(a,0,4,a.w,5,C(p,'fabric_light','eye_white'))
    elif theme=='alchemist' and layer=='outer':
        R(a,0,0,a.w,3,p['top'])
        R(a,0,2,a.w,3,p['top_highlight'])

def refine(a,part,layer,face,p,f):
    if part=='head':head(a,layer,face,p,f)
    elif part=='body':body(a,layer,face,p,f)
    elif part in ('left_arm','right_arm'):arm(a,layer,face,p,f,part)
    elif part in ('left_leg','right_leg'):leg(a,layer,face,p,f,part)


def hd_head(a,layer,face,p,f):
    """Hand-authored 16x16 portrait for 128+ formats, not a scaled 8x8 face.

    Positions use 16x16 logical cells across the 8x8 local UV face. Higher
    outputs still enlarge those cells. 64-pixel Java fallback remains separate.
    """
    if a.scale < 2: return
    h=p['hair'];d=p['hair_shadow'];l=p['hair_highlight'];s=p['skin']
    w=p['eye_white'];lash=C(p,'lash','brows');sh=p['skin_shadow']
    def B(x0,y0,x1,y1,col): a.rect(x0/2,y0/2,x1/2,y1/2,col)
    def T(x,y,col): B(x,y,x+1,y+1,col)
    if layer=='base' and face=='front':
        B(0,0,16,16,s)
        B(0,0,16,3,h)
        B(0,3,3,13,d);B(14,3,16,14,d)
        B(2,3,5,5,h);B(5,3,8,4,h);B(8,3,11,4,h)
        B(11,3,15,5,h)
        B(2,1,7,2,l);B(4,2,6,3,l);B(11,1,13,2,l)
        B(1,4,4,7,h);B(5,4,7,6,d)
        B(11,4,15,6,h);B(12,6,14,7,d)
        # 3x4 anime irises, clean sclera, eyelash and iris light reflection.
        B(4,7,7,8,lash);B(10,7,13,8,lash)
        B(4,8,6,11,p['eye_left']);B(10,8,12,11,p['eye_right'])
        B(6,8,7,11,w);B(12,8,13,11,w)
        T(5,8,w);T(11,8,w)
        B(4,11,6,12,C(p,'eye_light','eye_white'))
        B(10,11,12,12,C(p,'eye_light','eye_white'))
        T(3,11,C(p,'blush','mouth'));T(13,11,C(p,'blush','mouth'))
        B(7,13,9,14,p['mouth'])
        B(6,15,10,16,sh)
    elif layer=='outer' and face=='front':
        clear(a)
        B(0,0,6,2,l)
        B(0,2,4,6,h);B(2,5,4,8,d)
        B(3,3,5,5,h);T(6,4,d)
        B(11,0,15,2,d)
        B(14,2,16,13,h);B(0,6,2,14,d)
        st=C(p,'streak','trim');std=C(p,'streak_shadow','trim')
        B(0,6,2,10,st);B(1,10,2,12,std)
        T(12,2,C(p,'hairpin','accent'))
        T(11,3,C(p,'hairpin','accent'))
        T(12,3,C(p,'hairpin','accent'))
        T(13,3,C(p,'hairpin','accent'))
        T(12,4,C(p,'hairpin','accent'))
        # Mandatory identity anchor pixels at original 8x8-grid checkpoints.
        T(12,2,C(p,'hairpin','accent'))
        T(0,6,st)
    elif layer=='base' and face=='top':
        B(2,1,8,2,l);B(11,1,14,2,l)
        B(6,8,12,10,d)
    elif layer=='base' and face=='back':
        B(2,2,6,3,l);B(10,3,13,4,l)
        B(3,13,13,15,d)
    elif layer=='outer' and face=='back':
        B(2,3,4,12,h)
        B(11,4,14,15,h)

# Keep the public refine entrypoint explicit, so test suites can inspect it.
_refine_8x8=refine
def refine(a,part,layer,face,p,f):
    _refine_8x8(a,part,layer,face,p,f)
    if part=='head': hd_head(a,layer,face,p,f)
