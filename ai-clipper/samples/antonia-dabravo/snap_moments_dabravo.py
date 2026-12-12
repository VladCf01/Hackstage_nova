import json,sys
d=json.load(open(sys.argv[1]));segs=d['segments']
ALL=[w for s in segs for w in s.get('words',[]) if w['word'].strip()]
def seg_at(t): return min(segs,key=lambda s:abs(s['start']-t))
def mm(x): m,s=x.split(':');return int(m)*60+float(s)
# id, label, start_seg, start_word(optional), end_seg, kind, why, score
M=[
("01-femeie-independenta","„Să fii femeie independentă”","09:30.0",None,"10:12.6","quote","Lecția mamei: independență + bani pentru zile negre; replică citabilă, empowerment",0.93),
("02-bad-cop","„I'm bad cop” (mama a 3 copii)","11:12.5",None,"11:43.2","quote","Antonia despre educația băieților: 'nu sunt pe modern parenting' + punchline 'I'm bad cop'",0.86),
("03-furtul-ca-sa-fiu-cool","Prima și ultima dată când a furat","06:00.7",None,"06:27.4","story","Poveste cu punchline din copilărie (l-a aruncat la gunoi de frică); ton confesiv, foarte share-uibil",0.84),
("04-nuclear-fusion","Bomboana acră „Nuclear Fusion”","22:49.9",None,"23:23.6","reaction","Reacție vizuală + râs ('mi-au dat lacrimile'); format challenge, merge fără context",0.90),
("05-mi-e-rusine","„Vorbesc liniștit pentru că mi-e rușine”","24:43.5",None,"25:05.8","quote","Vulnerabilitate rară: timiditate și lipsă de încredere, apoi 'dar vorbesc'",0.88),
("06-nu-sunt-antonia-adevarata","Fanul care a zis că nu e Antonia adevărată","32:29.7","După","33:07.5","story","Poveste incredibilă: fan a falsificat pașaportul și a sunat la poliție; hook puternic",0.91),
("07-buna-seara-timisoara","„Bună seara, Timișoara!” (dar nu era)","46:24.4",None,"46:55.4","story","Gafă pe scenă salvată din mers; relatable, amuzant",0.85),
("08-varsta-biologica-69","Vârsta biologică 69 de la stres","46:58.4",None,"47:22.0","quote","Analize: vârstă biologică 69 din cauza stresului, acum terapie; subiect wellness cu discuții în comentarii",0.87),
]
FIX={  # Whisper mishearings, cross-checked with YouTube ro auto-captions + context (playbook Faza 6.3)
 "01-femeie-independenta":{"am":"mama:","amăzut":"","strău":"stradă","alt":"albi","binemersi":"bine-mersi"},
 "03-furtul-ca-sa-fiu-cool":{"alucat":"aruncat","urmăra":"urmărea"},
 "04-nuclear-fusion":{"Doxic":"Toxic","Ai":"Hai,","călzici":"că zici"},
 "05-mi-e-rusine":{"credere":"încredere"},
 "06-nu-sunt-antonia-adevarata":{"secestrată":"sechestrată","ficei":"fiicei","fii":"fiica","hârțuită":"hărțuită"},
 "07-buna-seara-timisoara":{"Câte":"Cât de","pe-am":"am"},
 "08-varsta-biologica-69":{"cât":"că"},
}
out=[]
for mid,label,ss,sw,es,kind,why,score in M:
    s0=seg_at(mm(ss)); s1=seg_at(mm(es))
    ws=s0['words']
    if sw: ws=ws[next(i for i,w in enumerate(ws) if w['word'].strip().startswith(sw)):]
    fw,lw=ws[0],s1['words'][-1]
    i0,i1=next(i for i,w in enumerate(ALL) if w is fw),next(i for i,w in enumerate(ALL) if w is lw)
    wmid=lambda w:(w["start"]+w["end"])/2
    st=max(fw['start']-0.2, wmid(ALL[i0-1])+0.02 if i0 else 0)        # never pull in the previous word
    en=min(lw['end']+0.4, wmid(ALL[i1+1])-0.02 if i1+1<len(ALL) else 1e9)  # nor the next one
    st,en=round(st,2),round(en,2)
    out.append(dict(id=mid,label=label,start=st,end=en,kind=kind,why=why,score=score,layout="track",**({"fix":FIX[mid]} if mid in FIX else {})))
    print(f"{mid:32s} {st:8.2f}-{en:8.2f} {en-st:5.1f}s | {s0['text'].strip()[:40]} ... {s1['text'].strip()[-40:]}")
src=dict(youtube_id="g_TOuKsXbRs",title="DA BRAVO! Podcast #82 cu Antonia",artist="Antonia",type="podcast",duration_s=3603,
 method="Whisper large-v3-turbo (ro) word timestamps; quotable lines 20-45 s picked by Claude from full transcript; face-tracked reframe (layout track)",
 rights="demo only (HACKSTAGE jury) - © DA BRAVO! / Mihai Bobonete, not for public distribution without consent")
json.dump(dict(source=src,moments=out),open(sys.argv[2],'w'),indent=2,ensure_ascii=False)
