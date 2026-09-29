import json
D = {}
def add(prefix, pairs):
    for k, v in pairs.items():
        D[prefix + k] = v

add('', {
 'game.title': '法阵工学', 'common.back': '返回',
 'nav.blueprint': '地脉蓝图', 'nav.studio': '阵图工坊', 'nav.codex': '阵律典', 'nav.stars': '星图',
})
add('res.', {
 'mana': '魔力', 'mana.desc': '凝华器将元素凝结为魔力，用于工坊升级。',
 'fire': '炎', 'fire.desc': '三角阵核汲取的元素。凝华为魔力 ×1。',
 'earth': '磐', 'earth.desc': '方阵核汲取的元素。凝华为魔力 ×1.5。',
 'water': '潮', 'water.desc': '六边阵核汲取的元素。凝华为魔力 ×2。',
 'wind': '岚', 'wind.desc': '辐条阵核汲取的元素。凝华为魔力 ×2.5。',
 'insight': '灵感', 'insight.desc': '灵感石台从元素流中提炼，用于研究。',
 'stardust': '星尘', 'stardust.desc': '重铸时由本轮累计魔力换得，用于点亮星图，永久保留。',
})
add('prim.', {'circle': '圆', 'tri': '正三角形', 'square': '正方形', 'hex': '正六边形', 'star': '星形', 'segment': '线段', 'ray': '射线'})
add('param.', {'cx': 'x', 'cy': 'y', 'r': 'r', 'R': 'R', 'rot': '∠', 'a': '∠', 'n': 'n', 'k': 'k', 'x': 'x', 'y': 'y', 'x1': 'x₁', 'y1': 'y₁', 'x2': 'x₂', 'y2': 'y₂'})
add('construct.', {'circumcircle': '外接圆', 'incircle': '内切圆', 'ring': '同心环', 'inscribe': '内接多边形', 'rotate': '旋转复制', 'mirror': '镜像', 'orbit': '等圆环绕'})
add('rule.', {
 'core.tri': '三角阵核', 'core.tri.desc': '正三角形构成阵核，汲取炎 0.10/s。',
 'core.square': '方阵核', 'core.square.desc': '正方形构成阵核，汲取磐 0.08/s。',
 'core.hex': '六边阵核', 'core.hex.desc': '正六边形构成阵核，汲取潮 0.06/s。',
 'core.spokes': '辐条阵核', 'core.spokes.desc': '三条及以上线段共用一个端点、等角展开，构成阵核，汲取岚 0.05×√n /s（n 为辐条数）。',
 'st.circum': '外接', 'st.circum.desc': '一个圆恰好经过阵核的全部顶点：该阵核 ×5。界环同样计入。',
 'st.incircle': '内切', 'st.incircle.desc': '一个圆与阵核的每条边相切：该阵核 ×2。',
 'st.echo': '同心回响', 'st.echo.desc': '与阵核同心、且大于其外接圆的圆带来回响：该阵核 ×(1+0.6(1−0.6ⁿ))，n 为这类圆的数量。',
 'st.vesica': '双鱼', 'st.vesica.desc': '两个等大的圆各自经过对方的圆心，阵核全部顶点落在两圆交叠之中：该阵核 ×3。',
 'st.starglow': '星辉', 'st.starglow.desc': '阵核的全部顶点落在星形 {n/k} 的内环之中：该阵核 ×(1+0.25n)。',
 'gl.rotation': '旋转对称', 'gl.rotation.desc': '整个法阵具有 n 重旋转对称：全部产出 ×(1+0.2(n−1))，n 以对称阶上限为顶。',
 'gl.mirror': '镜像对称', 'gl.mirror.desc': '整个法阵具有镜像对称轴：全部产出 ×1.2。',
 'gl.junction': '交汇', 'gl.junction.desc': '三个及以上图形交于同一点，每个交汇点使产出 +3%，数量以交汇上限为顶。',
 'gl.lead': '引线', 'gl.lead.desc': '起点位于界环之内的射线称为引线。生成阵每条引线产出 +8%；增幅阵每条引线吞吐 +50%。',
 'ld.anchor': '锚定', 'ld.anchor.desc': '图形的全部关键点（顶点、端点、起点、圆心）都落在其他图形上：该图形负荷 ×0.8。',
 'ld.settle': '负荷结算', 'ld.settle.desc': '负荷在承载之内时效率 100%；超出承载后，效率为 (承载÷负荷)²。',
})
add('rs.', {
 'square': '方之理', 'square.desc': '解锁正方形，开启方阵核（磐）。',
 'rotcopy': '回旋复写', 'rotcopy.desc': '解锁旋转复制：将图形绕中心等分复制，副本随原图联动。',
 'concentric': '同心术', 'concentric.desc': '解锁同心环构造与同心回响阵律。',
 'splitter': '地脉分流', 'splitter.desc': '解锁分流器：把一股元素流按比例分往多个去处。',
 'hex': '六合之理', 'hex.desc': '解锁正六边形，开启六边阵核（潮）。',
 'mirrorTool': '镜像术', 'mirrorTool.desc': '解锁镜像：沿轴线复制图形，副本随原图联动。',
 'amplifier': '增幅阵理论', 'amplifier.desc': '纯结构的法阵（由圆、线段与星形组成）成为增幅阵：连入蓝图后，放大流经它的元素流。',
 'orbit': '环绕术', 'orbit.desc': '解锁等圆环绕：以一个圆的圆周为轨道，均布六个等大的圆。',
 'segment': '线之理', 'segment.desc': '解锁线段，开启辐条阵核（岚）。',
 'symbrush': '对称画笔', 'symbrush.desc': '绘制时按 ×n 旋转对称自动复写每一笔。',
 'vesica': '双鱼之理', 'vesica.desc': '掌握双鱼阵律。',
 'anchor': '锚定之理', 'anchor.desc': '掌握锚定阵律，让相互依靠的图形负荷更轻。',
 'ray': '射线之理', 'ray.desc': '解锁射线，开启引线阵律。',
 'star': '星形之理', 'star.desc': '解锁星形 {n/k}，开启星辉阵律。',
 'junction': '交汇之理', 'junction.desc': '掌握交汇阵律。',
 'symcap': '高阶对称', 'symcap.desc': '对称阶上限 +2。',
})
add('tool.', {'symbrush': '对称画笔', 'amplifier': '增幅阵'})
add('named.', {
 'seed': '生命之种', 'seed.desc': '一个圆，与六个等大、圆心均布于其圆周之上的圆。',
 'hexagram': '六芒双环', 'hexagram.desc': '两个同心等大、相错 60° 的正三角形，辅以外接圆与内切圆。',
 'bonus.global': '全局产出 ×1.25 · 永久',
})
add('node.', {
 'sigil': '法阵', 'sigil.desc': '阵图的实例。编辑阵图后，全部实例同步更新。',
 'condenser': '凝华器', 'condenser.desc': '将流入的元素凝结为魔力：炎 ×1、磐 ×1.5、潮 ×2、岚 ×2.5。',
 'altar': '灵感石台', 'altar.desc': '从流入的元素中提炼灵感。汇入的元素种类越多，提炼越充分。',
 'splitter': '分流器', 'splitter.desc': '把流入的元素按设定的权重分往 2–3 个出口。',
})
add('stat.', {'capacity': '承载', 'precision': '精度下限', 'symCap': '对称阶上限', 'junctionCap': '交汇上限', 'slots': '阵位', 'k': '共鸣指数',
 'output': '全局产出', 'condense': '凝华倍率', 'insight': '灵感倍率', 'ampT': '增幅吞吐', 'offline': '离线时长上限', 'stardust': '星尘倍率'})
add('up.', {
 'title': '工坊', 'help': '点击购买一级，Shift + 点击连续购买。工坊升级在重铸后重新开始。',
 'tab.workshop': '工坊', 'tab.element': '元素', 'shiftHint': 'Shift + 点击：连续购买',
 'ink': '墨质精炼', 'ink.desc': '全部法阵的产出提升。',
 'capacity': '界环扩容', 'capacity.desc': '承载 +1，界环容纳更多图形。',
 'slots': '地脉扩展', 'slots.desc': '阵位 +1，蓝图可同时运行更多法阵。',
 'condense': '凝华效率', 'condense.desc': '凝华器产出的魔力 ×1.2。',
 'insight': '灵感共振', 'insight.desc': '灵感石台的产出 ×1.25。',
 'ampT': '地脉拓宽', 'ampT.desc': '增幅阵的吞吐 ×1.5。',
 'precision': '精度提升', 'precision.desc': '精度下限降低，更小的图形也能参与解析：12% → 8% → 5% → 3%。',
 'aff.fire': '炎之亲和', 'aff.earth': '磐之亲和', 'aff.water': '潮之亲和', 'aff.wind': '岚之亲和', 'aff.desc': '该元素的产出 ×1.5。',
 'echo': '回响调谐', 'echo.desc': '同心回响的强度提升。',
 'harmony': '对称谐振', 'harmony.desc': '旋转对称每一阶的加成提升。',
 'junction': '交汇拓展', 'junction.desc': '交汇上限 +2。',
 'anchor': '锚定精研', 'anchor.desc': '锚定图形的负荷进一步降低。',
 'starglow': '星辉凝练', 'starglow.desc': '星辉每一角的加成提升。',
 'vesica': '双鱼共鸣', 'vesica.desc': '双鱼的倍率提升。',
})
add('fam.', {'ink': '墨灵', 'ink.desc': '使魔墨灵自动购买墨质精炼。点击切换。', 'capacity': '环灵', 'capacity.desc': '使魔环灵自动购买界环扩容。点击切换。'})
add('star.', {
 'dawn': '启明', 'dawn.desc': '每轮以 100 魔力开始；全局产出 ×1.5。',
 'ward': '宽环', 'ward.desc': '承载 +2。',
 'ink': '墨灵', 'ink.desc': '唤醒使魔墨灵，自动购买墨质精炼；全局产出 ×1.25。',
 'k1': '共鸣 I', 'k1.desc': '共鸣指数 +0.05：几何产出越高，放大越显著。',
 'insight': '灵思', 'insight.desc': '灵感 ×3。',
 'condense': '凝华', 'condense.desc': '凝华倍率 ×2。',
 'ring': '环灵', 'ring.desc': '唤醒使魔环灵，自动购买界环扩容；凝华倍率 ×1.5。',
 'fine': '细笔', 'fine.desc': '精度下限 ×0.75。',
 'night': '长夜', 'night.desc': '离线时长上限 +8 小时。',
 'slot': '地脉', 'slot.desc': '阵位 +1。',
 'four': '四象', 'four.desc': '全部元素产出 ×2。',
 'k2': '共鸣 II', 'k2.desc': '共鸣指数 +0.08。',
 'ember': '余烬', 'ember.desc': '重铸后保留 25% 的墨质精炼等级。',
 'twelve': '十二律', 'twelve.desc': '对称阶上限 +4。',
 'echo': '回声', 'echo.desc': '星尘获取 ×1.5。',
})
add('stars.', {'eyebrow': 'Astra', 'far': '远方星座', 'far.help': '点亮全部星位后，远方的星座将指引升阶之路。', 'far.open': '升阶之路将在后续版本中展开。'})
add('reforge.', {
 'name': '重铸', 'help': '重铸把本轮累计魔力换成星尘。阵图库、蓝图、研究、阵律与星图全部保留；资源与工坊升级重新开始。',
 'runMana': '本轮累计魔力', 'gain': '可得星尘', 'goal': '累计 {n} 魔力即可重铸', 'next': '累计 {n} 魔力时再得 1 星尘',
 'do': '重铸', 'ready': '可以重铸', 'ready.desc': '前往星图重铸，可得 {n} 星尘。',
 'confirm.title': '重铸', 'confirm.go': '重铸',
 'confirm.body': '获得 {n} 星尘。\n保留：阵图库、蓝图、研究、阵律、星图。\n重新开始：魔力、元素、灵感与工坊升级。',
})
add('studio.', {
 'act.delete': '删除', 'act.detach': '解除联动', 'act.duplicate': '复制', 'act.guide': '辅助线',
 'amp.T': '吞吐 T', 'amp.T.help': '每秒可被放大的元素流上限，超出的部分原样通过。',
 'amp.m': '倍率 m', 'amp.m.help': '吞吐之内的元素流，流经此阵后乘以 m。',
 'analysis': '解析', 'analysis.help': '实时解析法阵的几何关系。悬停条目可高亮相关图形；点击待研究的条目可前往阵律典。',
 'bound': '联动于 #{seq} 的{name}',
 'cmd.title': '指令栏', 'cmd.placeholder': '输入指令，例如 circle r=0.5',
 'cmd.help': '按 / 聚焦。用指令精确绘制，例如 tri r=0.5 rot=90；#n 引用图形编号；数值支持表达式，如 sqrt(3)/2。Tab 补全，↑ ↓ 翻阅历史。',
 'defaultName': '阵图 {n}', 'efficiency': '效率', 'fit': '适应视图',
 'hint.first': '在界环中拖动，画出一个三角形',
 'instances': '{n} 个实例', 'instances.help': '保存后，蓝图中的全部实例同步更新。',
 'kind.amplifier': '增幅阵', 'kind.generator': '生成阵', 'library': '阵图库',
 'line.coreBase': '基础 {v}/s', 'line.count': '{n} 处', 'line.order': '{n} 重', 'line.pending': '研究后生效 · 点击前往阵律典',
 'load': '负荷', 'load.help': '每个图形与交点都带来负荷。负荷在承载之内时效率 100%；超出承载后，效率为 (承载÷负荷)²。',
 'new': '新建阵图',
 'output': '产出', 'output.help': '单个实例每秒的元素产出。阵效 P = {p}，经共鸣指数 k = {k} 与工坊、星图加成换算而来。',
 'phase.core': '阵核', 'phase.structure': '结构', 'phase.global': '全局', 'phase.load': '负荷', 'phase.named': '具名阵',
 'precision.help': '尺寸达到精度下限的图形参与解析。',
 'props': '属性', 'props.help': '数值框支持表达式，如 pi、sqrt(3)、1/3。角度以度为单位，回车确认。',
 'reason.guide': '辅助线用于定位与吸附', 'reason.merged': '与另一图形重合，合并计算',
 'reason.outside': '移回界环之内即可参与解析', 'reason.precision': '放大到精度下限以上即可参与解析',
 'redo': '重做', 'undo': '撤销', 'save': '保存', 'saveNew': '存入阵图库',
 'saved': '阵图已保存', 'saved.synced': '蓝图中的 {n} 个实例已同步', 'saved.new': '阵图已存入阵图库',
 'saved.placed': '已放入地脉蓝图，并接入凝华器', 'saved.library': '可在地脉蓝图中放置',
 'shapes': '参与图形', 'shapes.help': '参与解析的图形 / 全部图形。',
 'state.dirty': '有新的修改', 'state.new': '新阵图', 'state.saved': '已保存',
 'switch.title': '切换阵图', 'switch.body': '当前阵图有新的修改。切换后将打开所选阵图，本次修改随之清空。', 'switch.go': '切换',
 'symcap.help': '当前对称阶 / 对称阶上限。', 'toBlueprint': '前往蓝图',
 'tool.guideMode': '辅助线模式', 'tool.guideMode.help': '开启后，新绘制的图形成为辅助线：用于定位与吸附，负荷为零。',
 'tool.select': '选择', 'tool.snap': '智能吸附', 'tool.snap.help': '自动吸附圆心、顶点、交点、切点、等半径、圆周与极角。工坊升级「刻度盘」可加入更多极角刻度。',
 'tool.symbrush': '对称画笔', 'tool.symbrush.help': '每一笔都按 ×n 旋转对称自动复写。',
 'unknownResonance': '未知共鸣', 'unknownResonance.desc': '这组几何关系触发了一条未知的阵律。前往阵律典研究，即可掌握它。',
})
add('snap.', {'center': '圆心', 'vertex': '顶点', 'intersection': '交点', 'tangent': '相切', 'equal': '等半径', 'curve': '线上', 'polar': '极角'})
add('bp.', {
 'altar.kinds': '{n} 种元素', 'delete': '删除', 'delete.title': '删除阵图', 'delete.body': '删除「{name}」，以及它在蓝图中的全部实例。',
 'edit': '编辑', 'empty.cta': '进入阵图工坊', 'empty.eyebrow': 'First Sigil', 'empty.title': '绘制第一个法阵',
 'library': '阵图库', 'palette.design': '阵图', 'palette.none': '换个关键词试试', 'palette.search': '搜索节点',
 'place': '放入蓝图', 'slotHint': '扩展阵位即可运行', 'slots': '阵位',
 'slots.help': '蓝图中可同时运行的法阵数量。阵位之外的法阵处于待机，扩展阵位后即刻运行。', 'splitter.port': '出口',
})
add('codex.', {
 'title': '阵律典', 'tab.research': '研究', 'tab.rules': '阵律', 'tab.named': '图谱',
 'help.research': '消耗灵感与元素研究新的图元、构造与阵律。虚线卡片在察觉对应的未知共鸣后显现。',
 'help.rules': '阵律全览。掌握的阵律即刻作用于全部法阵。',
 'help.named': '以特定构形绘成的具名阵，发现后永久提升全局产出。',
 'named.unknown': '隐藏图谱', 'requires': '前置：{list}', 'research': '研究', 'researched': '已研究',
 'rule.unknown': '未知阵律',
 'rule.hint.core': '某种构形可以成为新的阵核。', 'rule.hint.structure': '某种环绕阵核的结构可以放大它。',
 'rule.hint.global': '某种整体的几何秩序可以放大全阵。', 'rule.hint.load': '某种构造方式可以减轻负荷。',
 'state.unknown': '未知', 'state.aware': '已察觉', 'state.mastered': '已掌握',
 'veiled': '待察觉', 'veiled.help': '在阵图工坊中触发对应的未知共鸣，这项研究便会显现。',
 'via': '研究「{name}」后掌握',
})
add('settings.', {
 'title': '设置', 'tab.general': '通用', 'tab.save': '存档', 'tab.stats': '统计',
 'audio': '音频', 'music': '音乐', 'sfx': '音效', 'geometrySound': '几何发声',
 'display': '显示', 'reduceMotion': '减少动效', 'uiScale': '界面缩放', 'numberFormat': '数字格式',
 'nf.standard': '标准', 'nf.scientific': '科学计数', 'nf.chinese': '中文单位', 'toTitle': '返回标题',
 'export': '导出存档', 'export.do': '生成并复制', 'export.done': '存档已复制到剪贴板', 'export.placeholder': '点击“生成并复制”获取存档文本',
 'import': '导入存档', 'import.placeholder': '粘贴存档文本', 'import.do': '导入', 'import.bad': '请检查存档文本是否完整',
 'import.confirm': '导入存档', 'import.confirm.body': '导入后，当前进度由该存档替换。', 'import.done': '存档已载入',
 'reset': '重置进度', 'reset.body': '清空全部进度，从头开始。', 'reset.do': '重置全部进度',
})
add('stats.', {'playTime': '游玩时长', 'runTime': '本轮时长', 'reforges': '重铸次数', 'fastest': '最快重铸', 'manaTotal': '累计魔力',
 'stardustTotal': '累计星尘', 'shapes': '绘制图形', 'designs': '阵图数量', 'rules': '已掌握阵律', 'named': '具名阵'})
add('offline.', {'title': '离线期间', 'capped': '已达时长上限', 'ok': '收下', 'cap': '离线时长上限'})
add('share.', {'title': '分享码', 'copy': '复制', 'copied': '已复制', 'import': '导入阵图', 'import.placeholder': '粘贴阵图分享码',
 'import.do': '导入', 'import.bad': '请检查分享码是否完整', 'import.done': '已导入「{name}」'})
add('title.', {'start': '开始', 'continue': '继续', 'playTime': '已游玩 {t}', 'build': '第二章 · 构型'})
add('toast.', {'aware': '察觉未知共鸣', 'aware.body': '「{name}」已在阵律典中显现', 'mastered': '掌握阵律 · {name}', 'named': '发现具名阵 · {name}',
 'unlock.altar': '灵感石台接入地脉', 'unlock.altar.body': '把元素引入石台，即可提炼灵感、开启研究', 'view': '查看', 'reforge': '重铸完成 · 星尘 +{n}'})
add('cmd.', {
 'circle': '绘制圆', 'tri': '绘制正三角形', 'square': '绘制正方形', 'hex': '绘制正六边形', 'star': '绘制星形', 'segment': '绘制线段', 'ray': '绘制射线',
 'circumcircle': '添加外接圆', 'incircle': '添加内切圆', 'ring': '添加同心环', 'inscribe': '在圆内作内接多边形', 'rotate': '旋转复制',
 'mirror': '镜像复制', 'orbit': '等圆环绕', 'delete': '删除图形', 'guide': '切换辅助线', 'move': '平移图形',
 'undo': '撤销', 'redo': '重做', 'save': '保存阵图', 'fit': '适应视图', 'clear': '清空画布',
 'msg.added': '已添加 #{seq}', 'msg.constructed': '已构造 {count} 个图形', 'msg.fits': '{name}适用于所选之外的图形类型',
 'msg.pick': '请先选择图形，或以 #n 指定', 'msg.research': '研究「{name}」后可用', 'msg.syntax': '格式：{syntax}',
 'msg.unknownVerb': '可用指令以 Tab 补全，例如 circle、tri、ring',
})
add('flavor.', {
 'title.tagline': '以几何为文法，以星辰为墨',
 'studio.empty': '空白的界环，是一切法阵的起点。',
 'library.empty': '阵图库静候你的第一幅作品。',
 'codex.research': '每一条阵律，都曾是某位学者深夜里的一次偶然。',
 'codex.rules': '几何从不说谎，它只等待被读懂。——《阵律典》扉页',
 'offline': '你离开的时候，地脉依旧流淌。',
 'stats': '工坊的账簿一丝不苟，记下每一笔墨迹。',
 'named.seed': '七圆相生，万象由此萌发。——《初阵考》',
 'named.seed.riddle': '一圆居中，六圆相随，各自经过彼此的心。',
 'named.hexagram': '上三角承天，下三角载地；双环为界，万物安于其间。',
 'named.hexagram.riddle': '两道三角相错而立，一环在外，一环在内。',
 'rs.amplifier': '有的法阵什么也不产出，它只让经过的一切变得更多。',
 'rs.hex': '蜂巢与雪花，早已懂得六的道理。',
 'rs.ray': '有起点，而无终点。',
 'rs.segment': '最短的路，也是最诚实的路。',
 'rs.square': '据说第一位学会画方的学徒，花了整整一个冬天。',
 'rs.star': '星形，是被折叠起来的多边形。',
 'rs.vesica': '两圆相交之处，古人称之为门。',
 'rule.core.tri': '三点定一面，火由此生。',
 'rule.core.square': '四隅既正，磐石自安。',
 'rule.core.hex': '六边相接，水便有了形状。',
 'rule.core.spokes': '风从中心吹向四方，从不偏袒任何一方。',
 'rule.st.circum': '圆是最古老的约束。把阵核关进圆里，它便不再流失。',
 'rule.st.incircle': '内切之圆，是阵核的心跳。',
 'rule.st.echo': '一圈圈涟漪，把同一个声音传得更远，也更轻。',
 'rule.st.vesica': '两尾鱼首尾相衔，门便开了。',
 'rule.st.starglow': '星的每一个角，都在为中心聚光。',
 'rule.gl.rotation': '转动它，它仍是它。这便是秩序。',
 'rule.gl.mirror': '镜中的法阵，与镜外的法阵彼此应和。',
 'rule.gl.junction': '三线交于一点，是巧合，也是约定。',
 'rule.gl.lead': '射线指向界环之外，那里有它要唤来的东西。',
 'rule.ld.anchor': '彼此倚靠的线条，承担更少的重量。',
 'rule.ld.settle': '界环能承载的，比你想象的少，也比你想象的多。',
})

# ── Round 2: guide, dial, edge cut ──────────────────────────────
add('guide.', {
 'draw': '在界环中画出第一个图形',
 'tip.draw': '左侧工具栏就是画笔。选一个图形，在界环中按住拖动：起点定中心，拖动定大小与朝向。',
 'undo': '随时可以撤销重画',
 'tip.undo': '想重画时点这里，或按 Ctrl+Z。选中图形后拖动控制点，也能继续微调。',
 'core': '画一个正三角形作为阵核',
 'tip.core': '正三角形是炎的阵核。以界环圆心为中心画出它，吸附会帮你精确对齐。',
 'circum': '让三角形拥有外接圆',
 'tip.circum': '外接圆让阵核产出 ×5。悬停预览，点击生成。',
 'tip.circum.select': '切换到选择工具，点选三角形，浮动操作栏会列出可用的构造。',
 'save': '保存阵图',
 'tip.save': '右侧解析面板显示这张阵图的产出。保存后，它会成为地脉蓝图中的一个节点。',
 'bp': '前往地脉蓝图',
 'go': '前往「{view}」继续',
 'flow': '让元素流入凝华器',
 'tip.connect': '从阵图节点右侧的端口拖出连线，接到凝华器的输入端。',
 'tip.flow': '元素正沿地脉流入凝华器，凝结为魔力。节点可以拖动、连线与替换。',
 'ink': '购买一级「墨质精炼」',
 'tip.ink': '魔力用于工坊升级。墨质精炼提升全部法阵的产出；按住 Shift 可连续购买。',
 'mana': '累计魔力，唤醒灵感石台',
 'altar': '让元素流向灵感石台',
 'tip.altar': '灵感石台把元素转化为灵感，研究需要它。把阵图节点的输出拖到这里；新连线会替换旧连线，随时可以改回凝华器。',
 'research': '研究「正方形」',
 'tip.research': '研究解锁新的图形、构造与阵律。点选卡片查看详情，再次点击即可研究。',
 'improve': '改良阵图，或绘制第二张',
 'tip.improve': '解析面板列出每条生效的阵律。悬停一行，画布会高亮相关几何。用更少的负荷换取更多倍率。',
 'grow': '让本轮魔力达到重铸门槛',
 'reforge': '重铸，换取星尘',
 'tip.reforge': '重铸已就绪。它把本轮的魔力与工坊升级化为星尘；阵图、研究与阵律全部保留。',
 'tip.reforge.go': '确认重铸，领取星尘。',
 'star': '点亮第一颗星',
 'tip.star': '星尘用于点亮星图，获得永久加成。从「启明」开始。',
 'ack': '知道了', 'hideTip': '收起提示', 'showTip': '显示提示', 'collapse': '收起',
 'complete': '序章完成', 'complete.body': '完整的一轮循环已经走通。接下来，去探索更精妙的几何。',
})
add('settings.', {
 'guide.section': '引导', 'guide': '显示新手引导', 'guide.restart': '重新开始引导', 'guide.restart.go': '重新开始',
})
add('bp.', {'edge.cut': '断开连线', 'edge.cut.keys': '右键 · Alt+点击'})
add('studio.', {
 'kindChange.title': '法阵类型变更',
 'kindChange.body': '这次修改让「{name}」由{from}变为{to}。',
 'kindChange.body.placed': '这次修改让「{name}」由{from}变为{to}。\n蓝图中的 {n} 个实例会同步变为{to}，并按新的端口重新整理连线。',
 'kindChange.go': '保存',
})
add('confirm.', {'quiet': '此类变更直接保存', 'quiet.help': '之后可在「设置 · 提示」中重新开启。'})
add('settings.', {'prompts': '提示', 'promptKindChange': '法阵类型变更时提醒'})

# ── Round 3: explore rules, techniques, deepening, drafting research, resonance ──
add('rule.', {
 'st.incircle.desc': '一个圆与阵核的每条边相切：该阵核 ×{v}。',
 'st.echo.desc': '与阵核同心、且大于其外接圆的圆带来回响：该阵核 ×(1+{a}×(1−0.6ⁿ))，n 为这类圆的数量；圆越多，越趋近 ×{v}。',
 'st.vesica.desc': '两个等大的圆各自经过对方的圆心，阵核全部顶点落在两圆交叠之中：该阵核 ×{v}。',
 'st.starglow.desc': '阵核的全部顶点落在星形 {n/k} 的内环之中：星形每有一个角，该阵核 +{v}%。',
 'gl.rotation.desc': '整个法阵具有 n 重旋转对称：全部产出 ×(1+{v}%×(n−1))，n 以对称阶上限为顶。',
 'gl.junction.desc': '三个及以上图形交于同一点，每个交汇点使产出 +{v}%，至多计入 {cap} 个。',
 'gl.lead.desc': '起点位于界环之内的射线称为引线。生成阵每条引线产出 +{v}%；增幅阵每条引线吞吐 +50%。',
 'ld.anchor.desc': '图形的全部关键点（顶点、端点、起点、圆心）都落在其他图形上：该图形负荷 ×{v}。',
})
add('hint.rule.', {
 'st.incircle': '一个圆，恰好贴住阵核的每一条边。',
 'st.echo': '在阵核之外，围绕同一个圆心再画几圈。',
 'st.vesica': '两个等大的圆，各自穿过对方的圆心。',
 'st.starglow': '把阵核安放在星形的怀抱之中。',
 'gl.junction': '让三个图形交于同一点。',
 'gl.lead': '一条从界环内部出发的射线。',
 'ld.anchor': '让一个图形的每个关键点，都落在其他图形上。',
})
add('rs.', {
 'ray.desc': '解锁射线。',
 'star.desc': '解锁星形 {n/k}。',
 'div6': '六分刻度', 'div12': '十二分刻度', 'div5': '五分刻度', 'div10': '十分刻度',
 'div7': '七分刻度', 'div16': '十六分刻度', 'div24': '二十四分刻度',
 'div.desc': '极角吸附加入 {v} 刻度：以 12 点方向为起点，每 {v} 一格。',
 'd.rotation': '谐振精研', 'd.rotation.desc': '旋转对称每一阶的加成提升。',
 'd.incircle': '内切精研', 'd.incircle.desc': '内切圆的倍率提升。',
 'd.echo': '回响精研', 'd.echo.desc': '同心回响的强度提升。',
 'd.vesica': '双鱼精研', 'd.vesica.desc': '双鱼的倍率提升。',
 'd.anchor': '锚定精研', 'd.anchor.desc': '锚定图形的负荷进一步降低。',
 'd.junction': '交汇精研', 'd.junction.desc': '每个交汇点的加成提升。',
 'd.lead': '引线精研', 'd.lead.desc': '每条引线为生成阵带来的加成提升。',
 'd.starglow': '星辉精研', 'd.starglow.desc': '星辉每一角的加成提升。',
})
add('tech.', {
 'rotate': '旋转复制', 'rotate.desc': '一键将图形绕界环中心等分复制，副本随原图联动。',
 'rotate.hint': '亲手把同一个图形绕界环中心等距画出三份或更多。',
 'mirror': '镜像', 'mirror.desc': '一键沿过中心的轴线镜像复制图形，副本随原图联动。',
 'mirror.hint': '亲手画出一对关于中心轴线互为镜像的图形。',
 'ring': '同心环', 'ring.desc': '一键为居中的图形添加同心环。',
 'ring.hint': '在居中的图形之外，围绕同一个圆心再画两个圆。',
 'orbit': '等圆环绕', 'orbit.desc': '一键以一个圆的圆周为轨道，均布六个等大的圆。',
 'orbit.hint': '画一个圆，再在它的圆周上等距放置四个或更多同样大小的圆。',
 'symbrush': '对称画笔', 'symbrush.desc': '绘制时，每一笔都按 ×n 旋转对称自动复写。',
 'symbrush.hint': '领悟旋转复制与镜像后，亲手画出一组同时具有旋转对称与镜像对称的离心图形。',
})
add('codex.', {
 'tab.techniques': '手法',
 'help.research': '消耗灵感与元素研究新的图元、体系与制图刻度。在工坊中发现的阵律，可在「精研」中继续强化。',
 'help.rules': '阵律全览。在阵图工坊中满足一条阵律，它便即刻被发现，并作用于全部法阵。',
 'help.techniques': '亲手完成一次构造，即可领悟对应的手法，获得一键构造工具。',
 'branch.form': '图元', 'branch.form.help': '新的图形，带来新的阵核与构形。',
 'branch.system': '体系', 'branch.system.help': '蓝图节点与法阵的整体能力。',
 'branch.drafting': '制图', 'branch.drafting.help': '极角吸附的新刻度，让精确的构形更快落笔。',
 'branch.deepen': '精研', 'branch.deepen.help': '已发现的阵律在此精研，每一级都让它更强。',
 'deepen': '继续精研', 'level': '等级 {l} / {max}', 'lv': 'Lv {l}', 'maxed': '已至满级',
 'snapStep': '刻度 {v}', 'tech.learned': '已领悟', 'tech.open': '待领悟', 'toDeepen': '精研 · {l}/{max}',
 'veiled': '待显现', 'veiled.help': '完成前置研究后，这项研究便会显现。',
 'veiled.rule': '待发现阵律', 'veiled.rule.help': '在阵图工坊中发现对应的阵律，这项精研便会显现。',
})
add('studio.', {
 'analysis.help': '实时解析法阵的几何关系。悬停条目可高亮相关图形。',
 'line.new': '新发现',
 'resonance': '共鸣迹象',
 'resonance.help': '当几何关系与一条待发现的阵律或具名阵只差一点时，这里会出现迹象。悬停条目可高亮相关图形。',
 'resonance.rule': '接近一条阵律', 'resonance.named': '接近一个具名阵',
 'resonance.row': '相关图形与精确位置相差约界环半径的 {d}。微调它们，即可触发。',
 'tool.snap.help': '自动吸附圆心、顶点、交点、切点、等半径、圆周与极角。阵律典「制图」研究可加入更多极角刻度。',
})
add('toast.', {'discovered': '发现阵律 · {name}', 'technique': '领悟手法 · {name}'})
add('guide.', {'tip.research': '研究解锁新的图形、体系与制图刻度，也能精研已发现的阵律。点选卡片查看详情，再次点击即可研究。'})
add('cmd.', {'msg.technique': '领悟「{name}」即可使用：{hint}'})
# ── Round 4: Chapter II · 构型 ──
add('res.', {
 'steam': '汽', 'steam.desc': '炎与潮交融而成的熔合元素。',
 'magma': '熔', 'magma.desc': '炎与磐交融而成的熔合元素。',
 'thunder': '霆', 'thunder.desc': '岚与潮交融而成的熔合元素。',
 'dust': '砂', 'dust.desc': '磐与岚交融而成的熔合元素。',
 'crown': '冕晶', 'crown.desc': '升阶所得。点亮冕环，并让今后每一轮的星尘收益持续提高。',
})
add('stat.', {'crown': '冕晶收益', 'fusion': '熔合效率'})
add('node.', {
 'fusion': '熔合炉', 'fusion.desc': '把两种基础元素按 1:1 熔合为一种熔合元素，其余元素原样送出。点击节点切换配方。',
 'fusion.recipe': '配方', 'fusion.made': '产出',
})
add('rule.', {
 'core.interstice': '间隙', 'core.interstice.desc': '图形的边彼此交叉时，围出的正三角形、正方形、正六边形成为衍生阵核，产出为同类阵核基础产出的 {v}%；同一元素的第 n 个衍生阵核按 0.7ⁿ 递减。',
 'st.chamber': '独室', 'st.chamber.desc': '一个圆容纳某个阵核的全部顶点，且圆内只有这一个阵核的中心：该阵核 ×{v}。',
 'st.chain': '链环', 'st.chain.desc': '一个圆同时是一个阵核的外接圆和另一个阵核的内切圆：两个阵核各 ×{v}，每个阵核至多计入两环。',
 'gl.concord': '协律', 'gl.concord.desc': '同一法阵中生效的结构阵律达到 3 种及以上：从第 3 种起，每种使全部产出 +{v}%。',
 'dv.confluence': '交融', 'dv.confluence.desc': '一对双鱼圆的两侧各安放一个阵核，两者元素可以交融：额外产出熔合元素，数量为 {v}×√(两者产出之积)。',
})
add('hint.rule.', {
 'core.interstice': '让两个多边形交错，留意它们之间围出的小图形。',
 'st.chamber': '给一个阵核一间只属于它的圆形房间。',
 'st.chain': '让一个圆，既托住里面的阵核，又被外面的阵核托住。',
 'gl.concord': '在一个法阵里，同时用上三种结构。',
 'dv.confluence': '在双鱼的两片鳞上，各放一个不同的阵核。',
})
add('flavor.rule.', {
 'core.interstice': '线与线之间，也住着光。',
 'st.chamber': '独处的火，烧得最旺。',
 'st.chain': '一环扣一环，力就传下去了。',
 'gl.concord': '三种和声，胜过一种高音。',
 'dv.confluence': '两条河在鱼腹里相遇。',
})
add('flavor.', {'rs.fusion': '古炉重燃的那一夜，城里下了一场温热的雨。'})
add('rs.', {
 'fusion': '熔合术', 'fusion.desc': '解锁熔合炉：把两种基础元素熔合为更高价值的熔合元素。',
 'symcap2': '至高对称', 'symcap2.desc': '对称阶上限 +6。',
 'junction2': '繁星交汇', 'junction2.desc': '交汇点计入上限 +15。',
 'd.interstice': '间隙精研', 'd.interstice.desc': '衍生阵核的产出比例提升。',
 'd.chamber': '独室精研', 'd.chamber.desc': '独室的倍率提升。',
 'd.chain': '链环精研', 'd.chain.desc': '链环的倍率提升。',
 'd.concord': '协律精研', 'd.concord.desc': '协律每种结构的加成提升。',
 'd.confluence': '交融精研', 'd.confluence.desc': '交融的熔合产出提升。',
})
add('up.', {
 'ink2': '深墨', 'ink2.desc': '每级使全部法阵的产出 ×1.2。',
 'capacity2': '界环加固', 'capacity2.desc': '每级承载 +1。',
 'steam': '汽化凝华', 'steam.desc': '每级使凝华效率 ×1.25。',
 'magma': '熔墨', 'magma.desc': '每级使全部法阵的产出 ×1.25。',
 'thunder': '雷鸣灵感', 'thunder.desc': '每级使灵感产出 ×1.25。',
 'dust': '砂流', 'dust.desc': '每级使增幅阵吞吐 ×1.25。',
 'f.fire': '星火', 'f.fire.desc': '每级使全部法阵的产出 ×4。星炉的升级跨越重铸保留。',
 'f.cap': '星界', 'f.cap.desc': '每级承载 +1。星炉的升级跨越重铸保留。',
 'f.k': '星律', 'f.k.desc': '每级共鸣指数 +0.02。星炉的升级跨越重铸保留。',
})
add('fam.', {
 'clock': '钟灵', 'clock.desc': '在本轮星尘速率越过峰值时自动重铸。点击切换。',
 'scribe': '书灵', 'scribe.desc': '自动研究可负担的研究，价格低者优先。点击切换。',
 'workshop': '匠灵', 'workshop.desc': '自动购买工坊升级，价格低者优先。点击切换。',
})
add('star2.', {
 'lens': '透镜', 'lens.desc': '熔合效率 ×1.5。',
 'k1': '共鸣 III', 'k1.desc': '共鸣指数 +0.05。',
 'fused': '四熔', 'fused.desc': '汽、熔、霆、砂产出 ×2。',
 'clock': '钟灵', 'clock.desc': '唤醒使魔钟灵：在星尘速率越过峰值时自动重铸。',
 'cap': '广环', 'cap.desc': '承载 +2。',
 'scribe': '书灵', 'scribe.desc': '唤醒使魔书灵：自动研究。',
 'night': '长夜', 'night.desc': '离线收益上限 +8 小时。',
 'slot': '第四座', 'slot.desc': '节点槽 +1。',
 'k2': '共鸣 IV', 'k2.desc': '共鸣指数 +0.05。',
 'fine': '细笔', 'fine.desc': '精度下限 ×0.8。',
 'dust': '星潮', 'dust.desc': '星尘收益 ×2。',
 'gate': '冕门', 'gate.desc': '共鸣指数 +0.05；点亮后可以升阶。',
})
add('star.', {
 'c.hand': '匠灵', 'c.hand.desc': '唤醒使魔匠灵：自动购买工坊升级。',
 'c.k': '冕律', 'c.k.desc': '共鸣指数 +0.05。',
 'c.cap': '冕环', 'c.cap.desc': '承载 +3。',
 'c.keep': '恒星', 'c.keep.desc': '升阶时保留第一星座。',
 'c.dust': '星源', 'c.dust.desc': '星尘收益 ×3；每次升阶后获得 20 星尘。',
 'c.fused': '冕熔', 'c.fused.desc': '汽、熔、霆、砂产出 ×3。',
 'c.insight': '冕灵', 'c.insight.desc': '灵感产出 ×5。',
 'c.slot': '冕座', 'c.slot.desc': '节点槽 +1。',
 'c.crown': '冕辉', 'c.crown.desc': '冕晶收益 ×1.5。',
 'c.k2': '归一之前', 'c.k2.desc': '共鸣指数 +0.1。',
})
add('ascend.', {'name': '升阶'})


# ── Round 4 UI: star skies, ward, ascension, trials, forge, fusion ──
add('stat.', {'fire': '炎产出', 'earth': '磐产出', 'water': '潮产出', 'wind': '岚产出'})
add('stars.', {
 'far.next': '更远的天区，将随下一次界环晋阶显现。',
 'sky.I': '第一星座', 'sky.I.eyebrow': 'Astra · I', 'sky.I.short': '初天',
 'sky.II': '第二星座', 'sky.II.eyebrow': 'Astra · II', 'sky.II.short': '次天',
 'sky.crown': '冕环', 'sky.crown.eyebrow': 'Corona', 'sky.crown.short': '冕环',
})
add('ward.', {
 '2': '二阶界环', '2.desc': '界环晋阶为二阶：开放第二星座、试炼、熔合术与五条新阵律。晋阶本身保留全部进度。',
 'eyebrow': '界环晋阶', 'do': '晋阶',
 'req.stars': '点亮第一星座 {n} 颗星', 'req.design': '拥有品质 P ≥ {p} 的生成阵', 'req.mana': '本轮累计魔力 {n}',
 'confirm.title': '晋阶界环', 'confirm.body': '界环将晋阶为「{name}」。当前进度全部保留，新的星座、试炼与阵律随之开放。', 'confirm.go': '晋阶',
})
add('ascend.', {
 'help': '升阶把本轮化为冕晶。资源、星尘、工坊与星炉升级、第一与第二星座、精研重新开始；法阵设计、形式 / 系统 / 制图研究、阵律、手法、试炼纪录与界环阶位保留。冕晶用于点亮冕环，累计冕晶越多，此后每一轮的星尘收益越高。',
 'need': '条件', 'req.gate': '点亮「{name}」', 'req.mana': '本轮累计魔力 {n}', 'gain': '可得冕晶', 'do': '升阶',
 'confirm.title': '升阶', 'confirm.body': '升阶将获得 {n} 冕晶。资源、星尘、升级、第一与第二星座和精研重新开始；法阵、研究、阵律、手法与试炼纪录保留。', 'confirm.go': '升阶',
})
add('trial.', {
 'light': '轻阵', 'light.desc': '承载固定为 4，绘制一个生成阵。最高品质 P 提高全部法阵的产出。',
 'lines': '线律', 'lines.desc': '只用线段与射线绘制一个生成阵。最高品质 P 提高岚的产出。',
 'single': '独核', 'single.desc': '绘制恰好含一个阵核的生成阵。最高品质 P 提高灵感产出。',
 'ten': '十笔', 'ten.desc': '用至多 10 个图形绘制一个生成阵。最高品质 P 提高凝华效率。',
 'circles': '纯圆', 'circles.desc': '只用圆绘制一个增幅阵。最高品质 P 提高增幅阵吞吐。',
 'rule.capacity': '承载 {n}', 'rule.prims': '图元：{list}', 'rule.shapes': '图形 ≤ {n}', 'rule.cores': '阵核 = {n}',
 'rule.generator': '生成阵', 'rule.amplifier': '增幅阵',
 'issue.prims': '请只使用规定的图元', 'issue.shapes': '图形数量需在 {n} 个以内', 'issue.cores': '需要恰好 {n} 个阵核（衍生阵核另计）',
 'issue.generator': '需要一个生成阵：放入至少一个阵核', 'issue.amplifier': '需要一个增幅阵：去掉全部阵核即可',
 'score': '当前品质', 'record': '纪录', 'submit': '提交纪录', 'exit': '离开试炼', 'enter': '进入试炼', 'none': '待挑战',
})
add('codex.', {
 'tab.trials': '试炼',
 'help.trials': '试炼给出固定的约束。在约束内绘制法阵并提交，品质 P 的最高纪录转化为一项永久加成：1 + 系数 × log₂(1 + P / 参考值)。纪录跨越重铸与升阶保留，随时可以刷新。',
})
add('toast.', {
 'trial': '试炼纪录 · {name} P {p}', 'ward': '界环晋阶 · {name}', 'ward.body': '第二星座、试炼与新的阵律已经开放。',
 'ascend': '升阶完成 · 冕晶 +{n}',
})
add('up.', {'tab.forge': '星炉', 'forge.help': '以星尘购买。星炉升级跨越重铸保留，升阶时重新开始。', 'familiars': '使魔'})
add('bp.', {'fusion.recipe': '{a} + {b} → {c}'})
for k in ['rs.rotcopy', 'rs.rotcopy.desc', 'rs.concentric', 'rs.concentric.desc', 'rs.mirrorTool', 'rs.mirrorTool.desc',
          'rs.orbit', 'rs.orbit.desc', 'rs.symbrush', 'rs.symbrush.desc', 'rs.vesica', 'rs.vesica.desc',
          'rs.anchor', 'rs.anchor.desc', 'rs.junction', 'rs.junction.desc',
          'up.echo', 'up.echo.desc', 'up.harmony', 'up.harmony.desc', 'up.anchor', 'up.anchor.desc',
          'up.starglow', 'up.starglow.desc', 'up.vesica', 'up.vesica.desc',
          'studio.unknownResonance', 'studio.unknownResonance.desc', 'toast.aware', 'toast.aware.body', 'toast.mastered',
          ]:
    D.pop(k, None)
json.dump(D, open('/home/ubuntu/sigilwright/src/i18n/zh-CN.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(len(D))
