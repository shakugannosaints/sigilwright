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
 'gl.rotation': '旋转对称', 'gl.rotation.desc': '整个法阵（含子法阵）具有 n 重旋转对称：本层普通阵核产出及放大增益 ×(1+0.2(n−1))，奖励阶数以对称阶上限为顶。',
 'gl.mirror': '镜像对称', 'gl.mirror.desc': '整个法阵（含子法阵）具有镜像对称轴：本层普通阵核产出及放大增益 ×1.2。',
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
 'runMana': '本轮累计魔力', 'gain': '可得星尘', 'goal': '本轮累计产出 {n} 魔力即可重铸（花费的同样计入）', 'next': '累计 {n} 魔力时再得 1 星尘',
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
 'saved.library': '前往地脉蓝图，从左侧阵图库把它拖入画布',
 'shapes': '参与图形', 'shapes.help': '参与解析的图形 / 全部图形。',
 'state.dirty': '有新的修改', 'state.new': '新阵图', 'state.saved': '已保存',
 'switch.title': '切换阵图', 'switch.body': '当前阵图有新的修改。切换后将打开所选阵图，本次修改随之清空。', 'switch.go': '切换',
 'symcap.help': '真实旋转对称阶 / 奖励阶数上限。同调按子法阵与外框的真实阶数判定。', 'toBlueprint': '前往蓝图',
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
 'reset': '删除存档', 'reset.body': '删除本机存档与新手引导记录，从第一分钟重新开始。音量与显示设置保持原样。建议先导出存档留作备份。', 'reset.do': '删除并重新开始',
})
add('stats.', {'playTime': '游玩时长', 'runTime': '本轮时长', 'reforges': '重铸次数', 'fastest': '最快重铸', 'manaTotal': '累计魔力',
 'stardustTotal': '累计星尘', 'shapes': '绘制图形', 'designs': '阵图数量', 'rules': '已掌握阵律', 'named': '具名阵'})
add('offline.', {'title': '离线期间', 'capped': '已达时长上限', 'ok': '收下', 'cap': '离线时长上限'})
add('share.', {'title': '分享码', 'copy': '复制', 'copied': '已复制', 'import': '导入阵图', 'import.placeholder': '粘贴阵图分享码',
 'import.do': '导入', 'import.bad': '请检查分享码是否完整', 'import.done': '已导入「{name}」'})
add('canvas.', {'home': '复位视图'})
add('title.', {'start': '开始', 'continue': '继续', 'playTime': '已游玩 {t}', 'build': '第六章 · 图录'})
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
 'tip.save': '右侧解析面板显示这张阵图的产出。保存后，它会进入阵图库，随时可以放进地脉蓝图。',
 'bp': '前往地脉蓝图',
 'go': '前往「{view}」继续',
 'place': '把阵图拖入蓝图',
 'tip.place': '左侧阵图库存放你保存的全部阵图。按住一张，拖到画布上，它就成为一个会运转的节点。',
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
 'edit': '回到工坊编辑阵图',
 'tip.edit': '双击阵图节点（或阵图库中的条目），即可在工坊继续编辑。保存后，蓝图中用到它的节点会一并更新。',
 'improve': '改良阵图，或绘制第二张',
 'tip.improve': '解析面板列出每条生效的阵律，悬停一行，画布会高亮相关几何。试着给三角形加一个内切圆，或再画一个倒置的三角形组成六芒星，保存后看看产出如何变化。',
 'grow': '本轮累计产出魔力达到重铸门槛（花费的魔力同样计入）',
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
 'gl.rotation.desc': '整个法阵（含子法阵）具有 n 重旋转对称：本层普通阵核产出及放大增益 ×(1+{v}%×(n−1))，奖励阶数以对称阶上限为顶。',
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
 'clock': '钟灵', 'clock.desc': '在本轮星尘速率越过峰值时自动重铸。可开启升阶保护，在满足升阶条件后暂停重铸。点击切换，开关随存档保留。',
 'clock.protectAscend': '可升阶时暂停自动重铸',
 'clock.protectAscend.help': '满足升阶条件时，钟灵会等待升阶，保留本轮积累。关闭此项后继续按星尘速率自动重铸；此项选择随存档保留。',
 'clock.waitingAscend': '等待升阶',
 'scribe': '书灵', 'scribe.desc': '自动研究可负担的科技，价格低者优先。可选择只研究已点过的科技。点击切换。',
 'scribe.onlyKnown': '只研究已点过的科技',
 'scribe.onlyKnown.help': '开启后，书灵只自动研究曾经点过的科技。首次研究由你手动选择；同一科技的后续等级与重置后的重新研究可自动完成。此项选择随存档保留。',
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
add('up.', {'tab.forge': '星炉', 'forge.help': '以星尘购买。星炉升级跨越重铸保留，升阶时重新开始。', 'familiars': '使魔', 'familiars.help': '使魔开关随存档保留，跨越重铸、升阶与归一；重新解锁时沿用上次选择。'})
add('bp.', {'fusion.recipe': '{a} + {b} → {c}'})
add('reforge.', {'rate': '星尘/分 {r} · 峰值 {p}', 'state.rising': '上升中', 'state.past': '已过峰值',
 'timing': '重铸时机', 'timing.help': '本轮的星尘/分钟 = 此刻可得星尘 ÷ 本轮时长。它先升后降：越过峰值后重铸，单位时间获得的星尘最多。标记变为金色时，正是重铸的好时机。'})

# ── v0.6: Chapter III · 嵌套 ──
add('res.', {'aether': '玄质', 'aether.desc': '第五元素，由正五边形阵核凝成，经凝华器直接存入。玄质的产出只随五边形构型与玄质倍率增长；它跨越重铸保留，用于玄质升级与第三阶的精研。'})
add('stat.', {'aether': '玄质产出', 'subDepth': '嵌套深度'})
add('prim.', {'pent': '正五边形', 'sub': '子法阵'})
add('param.', {'did': '嵌入'})
add('studio.', {'sub.empty': '保存一个生成阵，就可以把它嵌入到这里。'})
add('rule.', {
 'core.pent': '五之核', 'core.pent.desc': '正五边形是玄质阵核，基础产出 {v}。',
 'core.sub': '嵌套', 'core.sub.desc': '继承子阵几何产出，乘以半径平方与最终嵌入效率。品质超过 {q} 后按对数压缩；负载按展开复杂度计入。',
 'st.harmony': '和声', 'st.harmony.desc': '两个同心阵核的外接半径之比为 2、φ、√2 或 √3：每个这样的伙伴使该阵核 +{v}×，至多计入 {n} 个伙伴。',
 'st.pentad': '五芒', 'st.pentad.desc': '正五边形与顶点重合的 {5/2} 星形相叠：该玄质阵核 ×{v}。',
 'st.nest': '同调', 'st.nest.desc': '子法阵本体与本层普通图形构成的外框具有相同旋转对称阶，且子阵居中或形成该阶的完整旋转排列：该子阵核 ×{v}。',
})
add('hint.rule.', {
 'core.pent': '画一个正五边形。',
 'core.sub': '把一个已保存的生成阵，放进新法阵的一个圆里。',
 'st.harmony': '让两个同心阵核的大小，保持一个古老的比例。',
 'st.pentad': '在五边形的顶点上，连出一颗五芒星。',
 'st.nest': '在子法阵周围搭一圈框架，让里外拥有同样的对称。',
})
add('flavor.rule.', {
 'core.pent': '四元素之外，还有一样东西，把它们连在一起。',
 'core.sub': '法阵里的法阵，梦里的梦。',
 'st.harmony': '弦长减半，音高一个八度——圆也是如此。',
 'st.pentad': '五角里藏着黄金，五芒里藏着五角。',
 'st.nest': '小的像大的，大的像小的。',
})
add('flavor.', {
 'rs.pent': '第五条边落下的时候，墨是紫色的。',
 'rs.sub': '学院的老规矩：一张图纸，可以画进另一张图纸里。',
 'named.flower': '十九个圆，彼此经过对方的圆心。据说世界的蓝图就是这样画的。',
 'named.flower.riddle': '一个圆，六个邻居，再加十二个远亲。',
 'named.golden': '每一条对角线，都被下一条切成黄金。',
 'named.golden.riddle': '五边形里有星，星里又有五边形。',
})
add('named.', {
 'flower': '十九圆花', 'flower.desc': '十九个等大的圆排成六方格：中心一圆，外绕六圆，再外十二圆，相邻圆彼此经过圆心。',
 'golden': '黄金五芒', 'golden.desc': '正五边形、同顶点的 {5/2} 星形，以及星形中央倒置的内五边形。',
 'bonus.aether': '玄质产出 ×{v}',
})
add('rs.', {
 'pent': '五之形', 'pent.desc': '解锁正五边形：玄质的阵核。',
 'sub': '嵌套术', 'sub.desc': '解锁子法阵：把已保存的生成阵缩放嵌入另一个法阵。',
 'symcap3': '无尽对称', 'symcap3.desc': '对称阶上限 +6。',
 'd.pent': '五之核精研', 'd.pent.desc': '玄质阵核的基础产出提升。',
 'd.harmony': '和声精研', 'd.harmony.desc': '和声每个伙伴的加成提升。',
 'd.pentad': '五芒精研', 'd.pentad.desc': '五芒的倍率提升。',
 'd.nest': '同调精研', 'd.nest.desc': '同调的倍率提升。',
 'd.sub': '嵌套精研', 'd.sub.desc': '子阵核的产出比例提升。',
})
add('up.', {
 'tab.aether': '玄质',
 'aether.help': '以玄质购买。玄质与玄质升级跨越重铸保留，升阶时重新开始。',
 'a.k': '玄律', 'a.k.desc': '每级共鸣指数 +0.03。',
 'a.cap': '玄界', 'a.cap.desc': '每级承载 +1。',
 'a.eff': '玄镜', 'a.eff.desc': '每级使子阵核产出 ×1.25。',
 'a.depth': '玄渊', 'a.depth.desc': '每级嵌套深度 +1：子法阵中的子法阵也能产出。',
})
add('star.', {
 's3.aether': '玄光', 's3.aether.desc': '玄质产出 ×3。',
 's3.k1': '共鸣 V', 's3.k1.desc': '共鸣指数 +0.05。',
 's3.sub': '镜中镜', 's3.sub.desc': '子阵核产出 ×1.5。',
 's3.cap': '深环', 's3.cap.desc': '承载 +4。',
 's3.depth': '重渊', 's3.depth.desc': '嵌套深度 +1。',
 's3.fine': '毫芒', 's3.fine.desc': '精度下限 ×0.75。',
 's3.slot': '第五座', 's3.slot.desc': '节点槽 +1。',
 's3.sym': '万象', 's3.sym.desc': '对称阶上限 +6。',
 's3.dust': '星海', 's3.dust.desc': '星尘收益 ×3。',
 's3.k2': '共鸣 VI', 's3.k2.desc': '共鸣指数 +0.05。',
 's3.crown': '冕影', 's3.crown.desc': '冕晶收益 ×1.5。',
 's3.gate': '玄门', 's3.gate.desc': '共鸣指数 +0.1。',
 'c2.keep': '次恒', 'c2.keep.desc': '升阶时保留第二星座。',
 'c2.aether': '冕玄', 'c2.aether.desc': '玄质产出 ×3。',
 'c2.k': '内律', 'c2.k.desc': '共鸣指数 +0.05。',
 'c2.start': '余烬', 'c2.start.desc': '每次升阶后获得 100 万星尘。',
 'c2.cap': '内环', 'c2.cap.desc': '承载 +4。',
 'c2.slot': '内座', 'c2.slot.desc': '节点槽 +1。',
 'c2.crown': '冕心', 'c2.crown.desc': '冕晶收益 ×2。',
 'c2.k2': '归一', 'c2.k2.desc': '共鸣指数 +0.1。',
})
add('stars.', {'sky.III': '第三星座', 'sky.III.eyebrow': 'Astra · III', 'sky.III.short': '玄天'})
add('ward.', {
 '3': '三阶界环', '3.desc': '界环晋阶为三阶：开放玄质、正五边形、子法阵、第三星座、内冕环、三项试炼与五条新阵律。晋阶本身保留全部进度。',
 'req.ascend': '完成 {n} 次升阶', 'req.crown': '点亮冕环 {n} 颗星',
})
add('toast.', {
 'ward.body.2': '第二星座、试炼与新的阵律已经开放。',
 'ward.body.3': '玄质、子法阵、第三星座与新的阵律已经开放。',
})
add('trial.', {
 'pentad': '五律', 'pentad.desc': '只用正五边形、星形与圆绘制一个生成阵。最高品质 P 提高玄质产出。',
 'nest': '七笔', 'nest.desc': '用至多 7 个图形绘制一个生成阵，子法阵同样计为一笔。最高品质 P 提高子阵核产出。',
 'pair': '双生', 'pair.desc': '承载固定为 6，绘制恰好含两个阵核的生成阵。最高品质 P 提高星尘收益。',
})
add('up.', {'rw.fine': '恒精', 'rw.fine.desc': '精度下限始终保持在你曾经达到的最低纪录：升阶与归一之后，细小的阵核依旧清晰。'})
add('reforge.', {'help': '重铸把本轮累计魔力换成星尘。阵图库、蓝图、研究、阵律与星图全部保留；星炉升级、玄质与玄质升级同样保留；资源与工坊升级重新开始。'})
add('ascend.', {
 'help': '升阶把本轮化为冕晶。资源、星尘、玄质、工坊 / 星炉 / 玄质升级、第一至第三星座、精研重新开始；法阵设计、形式 / 系统 / 制图研究、阵律、手法、试炼纪录与界环阶位保留。冕环中的「恒星」「次恒」可让前两个星座跨越升阶保留。冕晶用于点亮冕环，累计冕晶越多，此后每一轮的星尘收益越高。',
})


# ── v0.7: Chapter IV · 曲线 ──
add('res.', {'seal': '律印', 'seal.desc': '归一时凝成的印记，永久保留。每一枚已获得的律印都提高魔力产出、星尘与冕晶收益，并可用于改写阵律。'})
add('stat.', {'seal': '律印收益'})
add('prim.', {'arc': '圆弧', 'rose': '玫瑰线', 'cycloid': '内摆线', 'spiral': '黄金螺线'})
add('param.', {'h': '拱高', 'q': '圈数', 'w': '旋向'})
add('studio.', {'spiral.wind': '切换旋向'})
add('rule.', {
 'st.stream': '流线', 'st.stream.desc': '首尾相接的圆弧围成闭合回路：回路内的阵核获得 +{v}%，每个平滑（相切）接缝的比例再提供至多 +{s}%，由回路内的阵核平分。',
 'st.width': '定宽', 'st.width.desc': '奇数边正多边形阵核，以每个顶点为圆心、经过对边两顶点画弧，围成定宽曲线：该阵核 ×{v}。',
 'st.petal': '花室', 'st.petal.desc': '阵核独居于玫瑰线的一片花瓣中：该阵核 ×{v}。每片花瓣都住着阵核时，整朵花再按花瓣数每片 +{b}%。',
 'st.lock': '尖锁', 'st.lock.desc': '内摆线的尖点落在多边形阵核的顶点上：每个锁住的顶点使该阵核 +{v}%。',
 'st.growth': '黄金生长', 'st.growth.desc': '同边数的阵核沿黄金螺线排列、每个是前一个的 1/φ：链上第三个起，每多一个阵核，链上全部阵核 +{v}%。',
})
add('hint.rule.', {
 'st.stream': '用几段圆弧首尾相接，围住一个阵核。',
 'st.width': '以三角形的每个顶点为圆心，画弧连接另外两个顶点。',
 'st.petal': '在玫瑰线的花瓣里放一个阵核。',
 'st.lock': '让内摆线的尖点，停在多边形的顶点上。',
 'st.growth': '沿着黄金螺线，放下一个比一个小的相同图形。',
})
add('flavor.rule.', {
 'st.stream': '水从不走直线，魔力也一样。',
 'st.width': '无论从哪个方向量，它都一样宽——井盖的秘密。',
 'st.petal': '每片花瓣都是一间安静的房间。',
 'st.lock': '尖点像一把钥匙，恰好插进锁孔。',
 'st.growth': '鹦鹉螺每长一圈，就把旧房间留给回忆。',
})
add('flavor.', {
 'rs.arc': '学院花了三百年，才承认圆的一部分也是圆。',
 'rs.rose': '格兰迪神父把它献给一位伯爵夫人，数学家们把它献给所有人。',
 'rs.cycloid': '小圆沿着大圆的内侧滚动，笔尖留下星星的轨迹。',
 'rs.spiral': '每转四分之一圈，就放大一个黄金比。',
 'named.reuleaux': '三段弧，处处等宽，能在两块平板之间无声地滚动。',
 'named.reuleaux.riddle': '一个三角形，学会了像圆一样滚动。',
 'named.trefoil': '三片花瓣，三个房客，一朵完整的三叶草。',
 'named.trefoil.riddle': '三瓣之花，瓣瓣有主。',
 'named.sequence': '五个图形沿着螺线退向中心，像回声一样变小。',
 'named.sequence.riddle': '一个比一个小，每一个都恰好是前一个的黄金分之一。',
})
add('named.', {
 'reuleaux': '勒洛三角', 'reuleaux.desc': '正三角形阵核，外绕三段以顶点为圆心的定宽圆弧。',
 'trefoil': '三叶', 'trefoil.desc': '三瓣玫瑰线，每片花瓣中各有一个三角形阵核。',
 'sequence': '黄金数列', 'sequence.desc': '五个或更多同边数阵核，沿一条黄金螺线依次缩小 1/φ。',
})
add('rs.', {
 'arc': '弧之术', 'arc.desc': '解锁圆弧：两点定弦，拖动定拱高。',
 'rose': '玫瑰线', 'rose.desc': '解锁玫瑰线（3 – 12 瓣）。',
 'cycloid': '内摆线', 'cycloid.desc': '解锁内摆线（3 – 12 尖）。',
 'spiral': '黄金螺线', 'spiral.desc': '解锁黄金螺线：每四分之一圈放大 φ。',
 'd.stream': '流线精研', 'd.stream.desc': '流线回路的基础加成提升。',
 'd.width': '定宽精研', 'd.width.desc': '定宽的倍率提升。',
 'd.petal': '花室精研', 'd.petal.desc': '花室的倍率提升。',
 'd.lock': '尖锁精研', 'd.lock.desc': '每个锁住顶点的加成提升。',
 'd.growth': '生长精研', 'd.growth.desc': '黄金生长每个链节的加成提升。',
})
add('up.', {
 'tab.rewrite': '改写',
 'rewrite.help': '以律印改写阵律本身。改写永久生效，跨越重铸、升阶与归一保留。',
 'rw.harmony': '三五和声', 'rw.harmony.desc': '和声额外接受 3:2 与 5:3 两个半径比。',
 'rw.echo': '长回响', 'rw.echo.desc': '回响的衰减由 0.6 提高到 0.7：更多同心环持续提供加成。',
 'rw.k': '律心', 'rw.k.desc': '每级共鸣指数 +0.05。',
 'rw.cap': '广环', 'rw.cap.desc': '每级承载 +4。',
 'rw.petal': '繁瓣', 'rw.petal.desc': '每片花瓣可容纳 2 个阵核，均获得花室加成。',
 'rw.lock': '共锁', 'rw.lock.desc': '界环上的顶点同样可以被尖点锁住。',
 'rw.keep': '恒辉', 'rw.keep.desc': '归一时保留第一星座。',
 'rw.seal': '印中印', 'rw.seal.desc': '每级律印收益 ×1.5。',
 'rw.stream': '宽流', 'rw.stream.desc': '流线回路按阵核数的平方根分配：回路里的阵核越多，总加成越高。',
 'rw.depth': '深嵌', 'rw.depth.desc': '嵌套深度 +1。',
})
add('star.', {
 's4.arc': '弧光', 's4.arc.desc': '流线基础加成 +20%。',
 's4.k1': '共鸣 VII', 's4.k1.desc': '共鸣指数 +0.05。',
 's4.petal': '花冠', 's4.petal.desc': '花室倍率 ×1.2。',
 's4.cap': '曲环', 's4.cap.desc': '承载 +6。',
 's4.lock': '星钥', 's4.lock.desc': '尖锁每个顶点 +10%。',
 's4.fine': '游丝', 's4.fine.desc': '精度下限 ×0.7。',
 's4.slot': '第六座', 's4.slot.desc': '节点槽 +1。',
 's4.width': '定衡', 's4.width.desc': '定宽倍率 ×1.25。',
 's4.crown': '冕曲', 's4.crown.desc': '冕晶收益 ×2。',
 's4.growth': '螺光', 's4.growth.desc': '黄金生长每个链节 +10%。',
 's4.dust': '星河', 's4.dust.desc': '星尘收益 ×5。',
 's4.gate': '律门', 's4.gate.desc': '律印收益 ×2。',
})
add('stars.', {'sky.IV': '第四星座', 'sky.IV.eyebrow': 'Astra · IV', 'sky.IV.short': '曲天'})

# ── v0.8 · Chapter V «地脉» ───────────────────────────────
add('', {
 'nav.ley': '阵位图',
 'ley.title': '阵位图',
 'ley.help': '蓝图中的每个节点都在阵位图的圆盘上占有一个位置。画出地脉：穿过三个及以上节点的直线会激活，并提高其上生成阵的产出。节点可以拖到地脉的交点上，让一个节点同时位于多条地脉。阵位图在所有重置中保留。',
 'ley.mean': '地脉倍率',
 'ley.mean.help': '所有生成阵地脉倍率的几何平均值。每个生成阵的产出乘以自身的地脉倍率。',
 'ley.seal': '律印',
 'ley.seal.help': '归一获得的律印 × (1 + 0.5 × log₂ 地脉倍率)。',
 'ley.lines': '地脉',
 'ley.lines.help': '可同时生效的地脉数量。按绘制顺序计入；超出的地脉以虚点显示，待上限提高后生效。第五星座与律印改写可以提高上限。',
 'ley.active': '{n} 条地脉已激活',
 'ley.rules': '地脉律',
 'ley.named': '地脉构型',
 'ley.named.more': '另有 {n} 种构型等待发现',
 'ley.nodes': '生成阵',
 'ley.degree': '{n} 线',
 'ley.points': '{n} 处',
 'ley.tool.move': '移动节点',
 'ley.tool.move.help': '拖动节点或地脉线来移动；空白处拖出方框可框选，Shift 加选，Ctrl+A 全选。选中单条地脉时拖动两端圆点可调整方向。快捷键 V。',
 'ley.tool.line': '绘制地脉',
 'ley.tool.line.help': '从一点拖到另一点，画出一条贯穿圆盘的地脉。端点吸附节点与交点。刚画好的地脉保持选中，拖动两端圆点即可微调。右键地脉直接删除。快捷键 L。',
 'ley.tool.delete': '删除地脉',
 'ley.tool.delete.help': '删除所有选中的地脉（Delete）。撤销 Ctrl+Z，重做 Ctrl+Shift+Z。',
 'ley.reset.pos': '节点重新环列',
 'ley.rule.line': '共线',
 'ley.rule.line.desc': '每条激活的地脉：其上每个节点 × (1 + 40% × (节点数 − 2))。一个节点位于多条地脉时逐条相乘。',
 'ley.rule.cross': '交汇',
 'ley.rule.cross.desc': '位于 n 条激活地脉交点上的节点 × 1.5^(n − 1)。',
 'ley.rule.ratio': '间距',
 'ley.rule.ratio.desc': '沿一条地脉，相邻两段间距之比为 φ 或 2（误差 2%）时，该地脉上的每个节点获得加成：× (1 + 50% × 命中数 / (节点数 − 2))。',
 'ley.named.quad': '完全四线形',
 'ley.named.quad.desc': '四条地脉两两相交于六个节点。所有生成阵 ×1.3。',
 'ley.named.quad.flavor': '四条线，六个交点——最小的完整对话。',
 'ley.named.grid': '井田',
 'ley.named.grid.desc': '八条地脉贯穿九个节点（三行、三列与两条对角线）。所有生成阵 ×1.6。',
 'ley.named.grid.flavor': '古代的田亩与古代的法阵用的是同一张纸。',
 'ley.named.pappus': '帕普斯构型',
 'ley.named.pappus.desc': '九个节点、九条地脉，每个节点位于三条地脉。所有生成阵 ×2。',
 'ley.named.pappus.flavor': '两条线上各取三点，交叉相连，三个交点必然共线。定理先于地脉一千年。',
 'ley.named.desargues': '德萨格构型',
 'ley.named.desargues.desc': '十个节点、十条地脉，每个节点位于三条地脉。所有生成阵 ×2.5。',
 'ley.named.desargues.flavor': '自一点透视的两个三角形，对应边的交点落在同一条线上。',
 'toast.ley.named': '发现地脉构型 · {name}',
 'toast.ley.named.body': '所有生成阵 {m}。',
 'ward.5': '五阶界环',
 'ward.5.desc': '界环晋阶为五阶：开放阵位图、第五星座、地脉研究与新的律印改写。地脉穿过蓝图节点，为生成阵提供乘区，并提高每次归一的律印。晋阶本身保留全部进度。',
 'toast.ward.body.5': '阵位图与第五星座已经开放。先在研究中完成「地脉之术」。',
 'ward.req.sealTotal': '累计获得 {n} 律印',
 'ward.req.unities': '完成 {n} 次归一',
 'rs.ley': '地脉之术',
 'rs.ley.desc': '开放阵位图：为蓝图节点安排位置，画出直线地脉。穿过三个及以上节点的地脉提高生成阵产出。',
 'flavor.rs.ley': '炉子摆在哪里，从来都不是小事。',
 'rs.ley2': '地脉延展',
 'rs.ley2.desc': '可同时生效的地脉 +2。',
 'rs.d.ley.line': '共线精研',
 'rs.d.ley.line.desc': '共线的每节点加成提升。',
 'rs.d.ley.cross': '交汇精研',
 'rs.d.ley.cross.desc': '交汇的底数提升。',
 'rs.d.ley.ratio': '间距精研',
 'rs.d.ley.ratio.desc': '间距的命中加成提升。',
 'stat.ley.lines': '地脉上限',
 'up.rw.lines': '改写 · 脉网',
 'up.rw.lines.desc': '每级可同时生效的地脉 +2。',
 'up.rw.lens': '改写 · 地镜',
 'up.rw.lens.desc': '增幅阵同样获得地脉倍率：其倍率 m 乘以自身节点的地脉倍率。',
})
add('stars.', {'sky.V': '第五星座', 'sky.V.eyebrow': 'Astra · V', 'sky.V.short': '脉天'})
add('star.', {
 's5.line': '引脉', 's5.line.desc': '共线的每节点加成 +10%。',
 's5.lines': '脉络', 's5.lines.desc': '地脉上限 +2。',
 's5.cross': '会点', 's5.cross.desc': '交汇底数 +0.1。',
 's5.slot': '脉座', 's5.slot.desc': '阵槽 +1。',
 's5.k': '脉共鸣', 's5.k.desc': '共鸣指数 k +0.05。',
 's5.ratio': '分寸', 's5.ratio.desc': '间距命中加成 +20%。',
 's5.lines2': '脉海', 's5.lines2.desc': '地脉上限 +2。',
 's5.seal': '脉印', 's5.seal.desc': '地脉对律印的加成系数 +0.25。',
 's5.slot2': '脉座 · 二', 's5.slot2.desc': '阵槽 +1。',
 's5.dust': '脉尘', 's5.dust.desc': '星尘 ×5。',
 's5.crown': '脉冕', 's5.crown.desc': '冕晶 ×2。',
 's5.gate': '脉门', 's5.gate.desc': '律印 ×2。',
})
add('ward.', {
 '4': '四阶界环', '4.desc': '界环晋阶为四阶：开放圆弧、玫瑰线、内摆线、黄金螺线、第四星座、归一与律印、两项试炼与五条新阵律。从此，最强的曲线生成阵会提高升阶的冕晶收益。晋阶本身保留全部进度。',
 'req.crownTotal': '累计获得 {n} 冕晶',
})
add('toast.', {'ward.body.4': '曲线、第四星座、归一与新的阵律已经开放。'})
add('unity.', {
 'name': '归一',
 'help': '归一把本轮的冕晶凝为律印。需要四阶界环、本周期累计冕晶，以及一个含曲线的高品质生成阵。冕晶、星图、全部升级（改写除外）、星尘、玄质与精研重新开始；法阵设计、形式 / 系统 / 制图研究、阵律、手法、试炼纪录、界环阶位、律印与改写保留。律印永久提高魔力产出、星尘与冕晶收益。',
 'req.crown': '本周期累计 {n} 冕晶',
 'req.curve': '含曲线的生成阵品质 P ≥ {p}',
 'do': '归一',
 'confirm.title': '归一',
 'confirm.body': '凝成 {n} 枚律印，开始新的周期。设计、研究、阵律、改写与界环阶位全部保留。',
 'confirm.go': '归一',
})
add('trial.', {
 'bloom': '七瓣', 'bloom.desc': '用至多 7 个图形绘制一个生成阵。最高品质 P 提高魔力产出。',
 'width': '定宽', 'width.desc': '只用三角形、正五边形、圆弧与圆绘制一个生成阵。最高品质 P 提高冕晶收益。',
})
add('reforge.', {'help': '重铸把本轮累计魔力换成星尘。阵图库、蓝图、研究、阵律与星图全部保留；星炉升级、玄质、玄质升级与阵律改写同样保留；资源与工坊升级重新开始。'})
add('ascend.', {'help': '升阶把本轮化为冕晶。资源、星尘、玄质、工坊 / 星炉 / 玄质升级、第一至第四星座、精研重新开始；法阵设计、形式 / 系统 / 制图研究、阵律、手法、试炼纪录与界环阶位保留。冕环中的「恒星」「次恒」可让前两个星座跨越升阶保留。冕晶用于点亮冕环，累计冕晶越多，此后每一轮的星尘收益越高。阵律改写与律印同样保留。'})
for k in ['rs.rotcopy', 'rs.rotcopy.desc', 'rs.concentric', 'rs.concentric.desc', 'rs.mirrorTool', 'rs.mirrorTool.desc',
          'rs.orbit', 'rs.orbit.desc', 'rs.symbrush', 'rs.symbrush.desc', 'rs.vesica', 'rs.vesica.desc',
          'rs.anchor', 'rs.anchor.desc', 'rs.junction', 'rs.junction.desc',
          'up.echo', 'up.echo.desc', 'up.harmony', 'up.harmony.desc', 'up.anchor', 'up.anchor.desc',
          'up.starglow', 'up.starglow.desc', 'up.vesica', 'up.vesica.desc',
          'studio.unknownResonance', 'studio.unknownResonance.desc', 'toast.aware', 'toast.aware.body', 'toast.mastered',
          ]:
    D.pop(k, None)
# ── v0.8 · Chapter VI «图录» ───────────────────────────────
add('', {
 'prim.itri': '等腰三角',
 'param.ax': '顶点 x',
 'param.ay': '顶点 y',
 'rs.itri': '等腰之术',
 'rs.itri.desc': '开放等腰三角形：从顶点拖向底角，轴线吸附四分之一转。可自由设定高与底宽，用来构造互锁的三角网。',
 'flavor.rs.itri': '把正三角形拉长一点，整片星空就换了一种读法。',
 'rule.core.itri': '炎锋',
 'rule.core.itri.desc': '每个等腰三角形成为一个炎核，基础 0.1。',
 'flavor.rule.core.itri': '顶点指向哪里，火就往哪里去。',
 'rule.st.concur': '三线共点',
 'rule.st.concur.desc': '至少三个不同等腰三角轮廓各提供一条不同直线，交于同一点时形成共点；共享、分段或重描的同一条直线按一条计算。每个三角形核心按自身参与的共点数获得加成：× (1 + 25% × 共点数)。',
 'hint.rule.st.concur': '让第三个三角形的一条边，恰好穿过另外两个三角形的边交点。',
 'flavor.rule.st.concur': '两条线相交是偶然，三条线交于一点是设计。',
 'rule.st.coaxis': '同轴',
 'rule.st.coaxis.desc': '顶点朝向相反、共享同一条轴线的等腰三角形结成对。轴上每一对使该轴所有三角形核心 × (1 + 30%)。',
 'hint.rule.st.coaxis': '沿同一条轴线，画一个顶点朝上、一个顶点朝下的三角形。',
 'flavor.rule.st.coaxis': '上升与下降共用一根脊柱。',
 'rule.st.bindu': '明点',
 'rule.st.bindu.desc': '位于至少五个等腰三角形内部的子法阵，按全图共点数获得加成：× (1 + 5% × 共点数)。',
 'hint.rule.st.bindu': '在层层三角形最深处，嵌入一个法阵。',
 'flavor.rule.st.bindu': '所有的线都在为中心那一点让路。',
 'named.yantra': '室利耶陀罗',
 'named.yantra.desc': '同一轴线上的等腰三角形中，至少四个朝向一侧、五个朝向另一侧，且这些三角形形成至少 18 个三线共点。所有生成阵 ×3。',
 'flavor.named.yantra': '四与五，上与下，九重三角在一点上彼此成全。',
 'flavor.named.yantra.riddle': '九重三角，四上五下，交点愈多愈近完满。',
 'rs.d.concur': '共点精研',
 'rs.d.concur.desc': '三线共点的每点加成提升。',
 'rs.d.coaxis': '同轴精研',
 'rs.d.coaxis.desc': '同轴的每对加成提升。',
 'ward.6': '六阶界环',
 'ward.6.desc': '界环晋阶为六阶：开放等腰三角、四条新阵律与图录。图录收藏风格各异的生成阵，每件作品提高全部产出与律印；收录七件、其中一件为室利耶陀罗，即完成毕业设计。晋阶本身保留全部进度。',
 'toast.ward.body.6': '图录已经开放。先在研究中完成「等腰之术」。',
 'ward.req.rewrites': '律印改写累计 {n} 级',
 'ward.req.leyDesargues': '在阵位图中发现德萨格构型',
 'album.goal': '毕业设计：收录 {n} 件作品，其中一件为室利耶陀罗',
 'nav.album': '图录',
 'album.title': '图录',
 'album.help': '图录收藏至多十二件生成阵作品。每件作品的风格由它最强的三条结构阵律决定，并要与每件已收录作品至多共享一条。品质 P 越高，作品带来的倍率越高。作品以快照保存，穿越每一次重置。收录七件作品、其中一件为室利耶陀罗，即完成毕业设计。',
 'album.mul': '图录倍率',
 'album.mul.help': '1 + 0.25 × Σ log₁₀ P（全部收录作品）。同时作用于产出与律印。',
 'album.slots': '{n} / {max} 件',
 'album.next': '下一件门槛 P ≥ {n}',
 'album.pick': '选择生成阵',
 'album.candidate': '候选作品',
 'album.sig': '风格',
 'album.enshrine': '收录',
 'album.replace': '以新版替换',
 'album.remove': '移出图录',
 'album.clash': '风格相近 · {name}',
 'album.empty': '收录第一件作品，图录就此展开。',
 'album.at': '收录于 {t}',
 'album.req.generator': '作品为生成阵',
 'album.req.sig': '具备三条结构阵律',
 'album.req.P': '品质 P ≥ {n}',
 'album.req.distinct': '与每件已收录作品至多共享一条风格阵律',
 'album.req.slot': '图录容量 {n} 件',
 'album.req.better': '品质高于已收录版本（P {n}）',
 'toast.album': '收录作品 · {name}',
 'toast.album.body': '图录倍率 {m}。',
 'ending.title': '法阵工学 · 毕业设计',
 'ending.body': '七件风格各异的作品与一座室利耶陀罗，共同构成了你的毕业设计。感谢游玩——所有进度都保留在这里，图录还有空位，每一件作品都可以继续打磨。',
 'ending.time': '累计游戏时间 {t}',
 'ending.works': '图录作品 {n} 件',
 'ending.continue': '继续打磨',
})

# v0.8 · album slots open with lifetime seals
add('album.', {
    'slot.sealed': '待启封的图录格',
    'slot.sealed.help': '累计获得 {n} 律印时开放。每次归一带来的律印都在为图录开辟新的位置。',
    'slots': '{n} / {max} 件（已开放）',
    'req.slot': '图录已开放 {n} 格',
})
D['album.help'] = D['album.help'].rstrip() + '图录格位随累计律印依次开放。'
# Every codex page is a draggable canvas.
for _k in [k for k in D if k.startswith('codex.help.')]:
    D[_k] = D[_k].rstrip() + '拖动画布即可浏览；滚轮平移，Shift + 滚轮横移，Ctrl + 滚轮缩放。'
# ── R6 · 文案收口 ──
add('', {'stat.tune': '{rule}强度', 'unity.gain': '可得律印', 'common.close': '关闭', 'studio.tool.group': '同组 {n} 种工具，再次点击展开', 'topbar.more': '另外 {n} 种资源', 'up.maxed': '已达最高等级',
 'studio.delta': '相对上次保存',
 'studio.delta.help': '与阵图库中已保存版本对比：阵效 P、负荷，以及新增（+）与失去（−）的阵律。保存后，蓝图中的实例同步为新版本。',
 'studio.bd.title': '从阵效到产出',
 'studio.bd.help': '每秒产出 = 阵效 P 的元素产出 × 工坊倍率。工坊倍率由共鸣、工坊与各元素加成相乘得到。',
 'studio.bd.mul': '工坊倍率',
 'studio.bd.boost': '共鸣 (10P)^(k−1)，k = {k}',
 'studio.saved.delta': 'P {a} → {b}（{d}）',
 'studio.saved.delta.synced': 'P {a} → {b}（{d}）· 蓝图中的 {n} 个实例已同步',
 'keys.title': '快捷键', 'keys.open': '查看', 'keys.tab.studio': '工坊', 'keys.tab.blueprint': '蓝图',
 'keys.undo': '撤销 / 重做', 'keys.pan.k': '空格 拖动', 'keys.pan': '平移画布（也可用中键或右键拖动）', 'keys.wheel.k': '滚轮', 'keys.zoom': '缩放',
 'keys.s.select': '选择工具', 'keys.s.hotkey.k': '图形字母', 'keys.s.hotkey': '切换到对应图形（见工具提示）', 'keys.s.esc': '取消预览 / 取消选择 / 回到选择',
 'keys.s.delete': '删除所选图形', 'keys.s.save': '存入阵图库', 'keys.s.dup': '复制所选图形', 'keys.s.all': '全选',
 'keys.s.nudge': '微移所选（按住 Shift 移动更多）', 'keys.s.shift': '加选 / 减选', 'keys.s.cycle.k': '同处再点', 'keys.s.cycle': '依次选中重叠的图形',
 'keys.s.labels': '按住显示图形标注', 'keys.s.fit': '界环适配视图',
 'keys.b.palette': '在指针处打开节点面板', 'keys.b.drag.k': '拖出阵图', 'keys.b.drag': '从阵图库放入蓝图', 'keys.b.dbl.k': '双击节点', 'keys.b.dbl': '在工坊中编辑该阵图',
 'keys.b.cut.k': '右键连线', 'keys.b.cut': '删除连线（Alt + 单击同效）', 'keys.b.delete': '删除所选节点或连线', 'keys.b.copy': '复制 / 粘贴节点', 'keys.b.dup': '就地复制节点',
 'keys.b.multi': '加选', 'keys.b.box.k': '左键拖动空白处', 'keys.b.box': '框选'})

# ── R6-3 · research tools, pinned target, guide stages ──────────
add('', {
 'codex.pin': '设为目标', 'codex.unpin': '取消目标',
 'codex.cost.have': '持有', 'codex.cost.need': '所需', 'codex.cost.gap': '缺口',
 'codex.filter.ready': '可研究',
 'pin.label': '目标', 'pin.ready': '可研究', 'pin.prereq': '先完成前置研究', 'pin.eta': '约 {t}',
 'pin.idle': '{res}产出 0/s', 'pin.go': '前往蓝图', 'pin.open': '查看目标研究', 'pin.clear': '取消目标',
 'guide.stage.1': 'Ⅰ 画出能量', 'guide.stage.2': 'Ⅱ 让它工作', 'guide.stage.3': 'Ⅲ 改良作品', 'guide.stage.4': 'Ⅳ 成长',
 'guide.stageDone': '{stage} · 完成',
 'guide.stageDone.1': '第一张阵图 P {p}{rules}',
 'guide.stageDone.2': '魔力 {rate}',
 'guide.stageDone.3': '改良 P {a} → {b}',
 'guide.stageDone.3.plain': '研究已开启',
})

# R6-4
add('', {'toast.discovered.multi': '共 {n} 条阵律，已记入阵律典。', 'album.rite.meta': 'P {p} · 图录第 {n} 幅 · 历时 {h}', 'album.rite.close': '收起'})

# ── Context menus (2026-10-01) ─────────────────────────────
add('', {
 'ctx.sel': '已选 {n} 个节点',
 'ctx.edit': '编辑阵图',
 'ctx.dbl': '双击',
 'ctx.dbl.name': '双击名称',
 'ctx.dup': '就地复制',
 'ctx.unlink': '断开全部连线',
 'ctx.delete': '删除节点',
 'ctx.delete.n': '删除 {n} 个节点',
 'ctx.rename': '重命名',
 'keys.b.ctx': '打开节点或阵图的操作菜单',
 'keys.b.ctx.k': '右键节点 / 阵图',
})
add('rs.', {'precision': '精细制图', 'precision.desc': '精度下限永久降低，更小的图形也能参与解析：12% → 8% → 5% → 3%。三级，研究后始终保留。'})

# ── R7 拾遗 (curios) + cryptic riddles (2026-10-01) ─────────────────
add('', {
 'named.c.twelve': '十二辰', 'flavor.named.c.twelve': '子丑寅卯，一圈走完，又是子时。', 'flavor.named.c.twelve.riddle': '六扇门，开两回，时辰便都到齐了。',
 'named.c.solar': '二十四气', 'flavor.named.c.solar': '立春到大寒，一格也不少。', 'flavor.named.c.solar.riddle': '四只蜂巢叠成一年，每一层只挪半个时辰。',
 'named.c.eight': '八方', 'flavor.named.c.eight': '四正四隅，无处不达。', 'flavor.named.c.eight.riddle': '两块田错开半角，风便从八面来。',
 'named.c.rings': '年轮', 'flavor.named.c.rings': '一年一圈，谁也不急。', 'flavor.named.c.rings.riddle': '树心不言，五度寒暑都写在脸上。',
 'named.c.trio': '三相', 'flavor.named.c.trio': '你中有我，我中有你，他中有我们。', 'flavor.named.c.trio.riddle': '三位旅人，各自住在另两位的门槛上。',
 'named.c.beads': '念珠', 'flavor.named.c.beads': '数到第八颗，又回到第一颗。', 'flavor.named.c.beads.riddle': '八颗露水，绕着一根看不见的线。',
 'named.c.medial': '三分', 'flavor.named.c.medial': '一分为四，中间那块朝下。', 'flavor.named.c.medial.riddle': '山倒过来，恰好坐进山的腰。',
 'named.c.squared': '天圆地方', 'flavor.named.c.squared': '古人量天，用的是一把方尺。', 'flavor.named.c.squared.riddle': '天衔地，地衔天，天又衔地。',
 'named.c.cross': '十字', 'flavor.named.c.cross': '路口，是最早的法阵。', 'flavor.named.c.cross.riddle': '东西一线，南北一线，谁也不肯偏半分。',
 'named.c.sun': '日轮', 'flavor.named.c.sun': '正午时分，影子最短。', 'flavor.named.c.sun.riddle': '一处源头，八道光各守一方。',
 'named.c.wheel': '法轮', 'flavor.named.c.wheel': '转一圈，经文便念过一遍。', 'flavor.named.c.wheel.riddle': '车毂无言，八根辐条替它说话。',
 'named.c.hive': '蜂巢', 'flavor.named.c.hive': '蜂不学几何，却从不算错。', 'flavor.named.c.hive.riddle': '七间屋子，墙都借给了邻居。',
 'named.c.grid': '九宫', 'flavor.named.c.grid': '横竖斜，三数之和皆十五。', 'flavor.named.c.grid.riddle': '洛水出龟，背上的方格一个也不空。',
 'named.c.pentacle': '护符', 'flavor.named.c.pentacle': '旧时门楣上常刻这个，防的是什么，已无人记得。', 'flavor.named.c.pentacle.riddle': '一笔不断，五次折返，再围一道篱笆。',
 'named.c.eye': '天眼', 'flavor.named.c.eye': '它看见的，比你画的更多。', 'flavor.named.c.eye.riddle': '两轮月相叠之处，有人睁开了眼。',
 'named.c.moon': '弦月', 'flavor.named.c.moon': '缺的那一块，留给明天。', 'flavor.named.c.moon.riddle': '小月贴着大月的内壁，只肯吻一处。',
 'named.c.web': '蛛网', 'flavor.named.c.web': '猎物在等风，织工在等猎物。', 'flavor.named.c.web.riddle': '三重篱笆，一位织工从中心往外拉丝。',
 'named.c.cube': '立方', 'flavor.named.c.cube': '平面上的第三维，只是一个温柔的错觉。', 'flavor.named.c.cube.riddle': '一块六角的石头，从心里劈三刀，便有了厚度。',
 'named.c.seven': '七曜', 'flavor.named.c.seven': '日月与五星，一周七日由此得名。', 'flavor.named.c.seven.riddle': '七颗游星牵手，隔人而握，外有一环。',
 'named.c.eightfold': '八极', 'flavor.named.c.eightfold': '极者，尽头也；八极，便是天涯。', 'flavor.named.c.eightfold.riddle': '八角之星，驮着两块错位的田。',
 'named.c.lotus': '莲座', 'flavor.named.c.lotus': '莲出淤泥，瓣瓣向心。', 'flavor.named.c.lotus.riddle': '十二片花瓣，每一片都回头望着花心。',
 'named.c.ten': '十天干', 'flavor.named.c.ten': '甲乙丙丁，戊己庚辛，壬癸。', 'flavor.named.c.ten.riddle': '两只五指的手，掌心相对。',
 'named.c.pent5': '五重', 'flavor.named.c.pent5': '望进去，像走廊一样深。', 'flavor.named.c.pent5.riddle': '五扇同样的窗，一扇比一扇远。',
 'named.c.six': '六子', 'flavor.named.c.six': '长得一样，各自朝着不同的方向。', 'flavor.named.c.six.riddle': '同一张脸，照进六面环立的镜子。',
 'named.c.gemini': '双子', 'flavor.named.c.gemini': '隔着中心相望。', 'flavor.named.c.gemini.riddle': '同一个梦，在世界的两端同时醒来。',
 'named.c.taiji': '太极', 'flavor.named.c.taiji': '阴中有阳，阳中有阴。', 'flavor.named.c.taiji.riddle': '两尾鱼衔着彼此，把一口井分成昼夜。',
 'named.c.astroid': '星芒', 'flavor.named.c.astroid': '一枚内摆的星，四只脚都站在地上。', 'flavor.named.c.astroid.riddle': '轮子在轮子里打滚，四次撞上方墙的角。',
 'named.c.deltoid': '三尖', 'flavor.named.c.deltoid': '行走于三角之中的曲线。', 'flavor.named.c.deltoid.riddle': '三只脚的滚轮，每一步都落在山尖。',
 'named.c.triskele': '三曲腿', 'flavor.named.c.triskele': '它站着，也在旋转。', 'flavor.named.c.triskele.riddle': '三条腿绕着同一个膝盖奔跑。',
 'named.c.clover': '四叶', 'flavor.named.c.clover': '据说找到它的人，运气会好一点。', 'flavor.named.c.clover.riddle': '第四片叶子，要用一枚戒指圈住才算数。',
 'named.c.pentcusp': '五尖', 'flavor.named.c.pentcusp': '每一个尖都恰好顶住一个角。', 'flavor.named.c.pentcusp.riddle': '滚轮换了五只脚，屋子也换成五面墙。',
 'named.c.hexcusp': '六尖', 'flavor.named.c.hexcusp': '蜂巢里有一颗在打滚的星。', 'flavor.named.c.hexcusp.riddle': '六只脚，六个角，一步也不踏空。',
 'named.c.mandala': '坛城', 'flavor.named.c.mandala': '坛城不求完成，只求完整。', 'flavor.named.c.mandala.riddle': '花也是八，星也是八，外面还有一口井。',
 'named.c.hourglass': '沙漏', 'flavor.named.c.hourglass': '翻过来，再来一次。', 'flavor.named.c.hourglass.riddle': '两座山尖对尖，时间从那一点漏下去。',
 'named.c.rhomb': '菱', 'flavor.named.c.rhomb': '水面以下，是另一座山。', 'flavor.named.c.rhomb.riddle': '山和它的倒影，共用一道水平线。',
 'named.c.peak': '山', 'flavor.named.c.peak': '山字，本就是这样写的。', 'flavor.named.c.peak.riddle': '三座峰连成一脉，中间那座最高。',
 'ley.named.c.ltrio': '三才', 'ley.named.c.ltrio.desc': '三条地脉两两相交于三个节点。', 'ley.named.c.ltrio.flavor': '最小的一张地脉网。', 'ley.named.c.ltrio.flavor.riddle': '三条路两两相遇，于是有了天、地、人。',
 'ley.named.c.lhub': '万脉归一', 'ley.named.c.lhub.desc': '一个节点上汇聚五条以上地脉。', 'ley.named.c.lhub.flavor': '所有的路都通向这里。', 'ley.named.c.lhub.flavor.riddle': '五条河流向同一口泉。',
 'named.curio.desc': '拾遗：一次性的小奖励。',
 'named.curio.reward': '拾遗奖励',
 'named.curio.r.floor': '{up}立即 +{now} 级，此后每轮至少 {lv} 级',
 'named.curio.r.floor0': '{up}此后每轮至少 {lv} 级',
 'named.curio.r.burst': '立即获得 {min} 分钟的{res}产出',
 'named.curio.r.cut.reforge': '立即获得此刻重铸可得星尘的 {pct}',
 'named.curio.r.cut.ascend': '立即获得此刻升格可得冠冕的 {pct}',
 'named.curio.r.cut.unity': '立即获得此刻归一可得律印的 {pct}',
 'named.curio.r.start': '每轮开始时持有 {v} 魔力',
 'toast.curio': '拾遗 · {name}',
 'toast.curio.body': '{r}。',
 'codex.named.major': '具名阵',
 'codex.named.curio': '拾遗',
 'codex.named.curio.unknown': '未解之页',
 'codex.named.curio.help': '散落在寻常构图里的小发现，每一则在首次画出时发放一次小奖励。页边只留下一行隐语。',
 # Major riddles, rewritten as cryptic verse (R7)
 'flavor.named.seed.riddle': '一粒种子，六个同胞，每一个都睡在另一个的心口。',
 'flavor.named.hexagram.riddle': '天与地相错而立，外有城墙，内有井。',
 'flavor.named.flower.riddle': '种子开了花，花又生出十二个远亲。',
 'flavor.named.golden.riddle': '手里握着星，星里又藏着一只倒着的手。',
 'flavor.named.reuleaux.riddle': '三把弓，各以对角为心，绕出一块会滚的石头。',
 'flavor.named.trefoil.riddle': '三瓣花，每一瓣都住着一座小山。',
 'flavor.named.sequence.riddle': '一个跟着一个走进螺壳，每一步都缩成黄金之一。',
 'flavor.named.yantra.riddle': '四者向天，五者向地；九重之间，交点即是祷词。',
})
# R8 · mobile layout
D.update({
 'settings.layout': '界面布局',
 'settings.layout.auto': '自动',
 'settings.layout.desktop': '桌面',
 'settings.layout.mobile': '手机',
 'nav.blueprint.short': '蓝图', 'nav.studio.short': '工坊', 'nav.ley.short': '阵位', 'nav.album.short': '图录', 'nav.codex.short': '阵律', 'nav.stars.short': '星图',
})
# R8 · phone wording variants (`key.m` replaces `key` in the phone layout)
_PAN = '拖动画布即可浏览；滚轮平移，Shift + 滚轮横移，Ctrl + 滚轮缩放。'
for _k in [k for k in list(D) if k.startswith('codex.help.') and _PAN in D[k]]:
    D[_k + '.m'] = D[_k].replace(_PAN, '单指拖动浏览，双指缩放。')
D.update({
 'bp.edge.cut.keys.m': '长按连线',
 'guide.place.m': '把阵图放进蓝图',
 'guide.tip.altar.m': '灵感石台把元素转化为灵感，研究需要它。从阵图节点的输出端口拖出连线接到这里；新连线会替换旧连线，随时可以改回凝华器。',
 'guide.tip.circum.m': '外接圆让阵核产出 ×5。点按即可生成。',
 'guide.tip.draw.m': '底部工具条就是画笔。选一个图形，在界环中按住拖动：起点定中心，拖动定大小与朝向。双指可以缩放画布。',
 'guide.tip.edit.m': '长按阵图节点，选择「编辑」，即可在工坊继续编辑。保存后，蓝图中用到它的节点会一并更新。',
 'guide.tip.improve.m': '上拉底部的解析栏，可以看到每条生效的阵律，点按一行，画布会高亮相关几何。试着给三角形加一个内切圆，或再画一个倒置的三角形组成六芒星，保存后看看产出如何变化。',
 'guide.tip.ink.m': '魔力用于工坊升级。墨质精炼提升全部法阵的产出；长按可连续购买。',
 'guide.tip.place.m': '底部「阵图库」存放你保存的全部阵图。点按一张，它就进入蓝图，成为一个会运转的节点。',
 'guide.tip.save.m': '底部解析栏显示这张阵图的产出。保存后，它会进入阵图库，随时可以放进地脉蓝图。',
 'guide.tip.undo.m': '想重画时点这里。选中图形后拖动控制点，也能继续微调。',
 'ley.tool.delete.help.m': '删除选中的地脉。',
 'ley.tool.line.help.m': '从一点拖到另一点，画出一条贯穿圆盘的地脉。端点吸附节点与交点。点选地脉后可删除。',
 'studio.analysis.help.m': '实时解析法阵的几何关系。点按条目可高亮相关图形。',
 'studio.resonance.help.m': '当几何关系与一条待发现的阵律或具名阵只差一点时，这里会出现迹象。点按条目可高亮相关图形。',
 'studio.saved.library.m': '前往地脉蓝图，在底部阵图库点按它即可放入',
 'up.help.m': '点按购买一级，长按连续购买。工坊升级在重铸后重新开始。',
 'up.shiftHint.m': '长按：连续购买',
 'bp.sheet.library': '阵图库',
 'bp.sheet.upgrades': '升级',
 'codex.detail': '详情',
 'studio.saveNew.m': '存入',
 'ward.ready': '可推进',
})
# R10 · insert a design / clipboard / whole-selection transform
D.update({
 'studio.insert': '插入',
 'studio.insert.help': '把一个已保存的阵图整体插入当前阵图，成为可自由编辑的普通图形，位置与原图一致；图形之间的构造关联一并保留。插入后整组处于选中状态，拖动即可移动，拖动外环右侧方块缩放、上方圆点旋转。',
 'studio.insert.help.sub': '想让阵图作为一个整体参与计分并随原图更新，请使用「子阵」图元。',
 'studio.insert.from': '插入阵图',
 'studio.insert.n': '{n} 个图形',
 'studio.paste': '粘贴',
 'studio.act.copy': '复制',
 'studio.act.duplicate': '创建副本',
 'studio.xf.scale': '拖动以缩放整组（吸附 1/2、1/√3、1/φ 等常用比例）',
 'studio.xf.turn': '拖动以旋转整组（吸附已解锁的角度）',
 'cmd.turn': '整体旋转选中图形（a=角度，可用 x= y= 指定中心）',
 'cmd.scale': '整体缩放选中图形（f=倍率，可用 x= y= 指定中心）',
 'cmd.msg.scale': '倍率需为正数',
 'cmd.msg.failed': '执行遇到异常，请重试。',
})
# R11 · ring inscription (铭环)
D.update({
 'stat.ins.slots': '铭位', 'stat.ins.cap': '单系上限',
 'ins.house.fire': '炎系', 'ins.house.water': '潮系', 'ins.house.earth': '磐系', 'ins.house.wind': '岚系',
 'ins.house.fused': '熔系', 'ins.house.aether': '玄系', 'ins.house.amp': '增系', 'ins.house.bal': '衡系',
 'ins.mode.0': '起', 'ins.mode.1': '承', 'ins.mode.2': '合',
 'ins.glyph.label': '{house} · {mode}（{letter}）',
 'ins.title': '铭环', 'ins.button': '铭文',
 'ins.help': '在界环外写一圈铭文。每个字符化为一枚铭字，按所属字系为全阵提供额外倍率。',
 'ins.help.full': '任何文字都可书写：拉丁字母按字母表依次归入八个字系（每系起、承、合三字），数字与其他文字按字符本身稳定地映射为某一铭字，空格与标点是词的分隔。\n同一字系的铭字越多，该系倍率越高，增长逐渐放缓，并以「单系上限」为顶。炎、潮、磐、岚、熔、玄六系作用于产出对应元素的阵；增系作用于增幅阵的倍率；衡系提高负载容量。\n只计入前若干枚铭字（铭位）；铭环只计算最外层阵图，子阵自带的铭文作为装饰保留。',
 'ins.slots.help': '当前可计入 {n} 枚铭字；更多的铭字以淡色显示，作为装饰。',
 'ins.count': '{n} / {m}',
 'ins.placeholder': '写下铭文……',
 'ins.empty': '铭环空白。',
 'ins.palette': '字根', 'ins.clear': '抹去', 'ins.divider': '分隔（空格）', 'ins.capped': '已达上限',
 'ins.fx.element': '{house}：提高本阵对应元素的产出，单系最高 {cap}。',
 'ins.fx.amp': '{house}：提高增幅阵的倍率 m 的增益部分，单系最高 {cap}。',
 'ins.fx.capacity': '{house}：提高本阵的负载容量。',
 'ins.fx.need.element': '{house}：作用于产出对应元素的生成阵。',
 'ins.fx.need.amp': '{house}：作用于增幅阵。',
 'ins.fx.need.capacity': '{house}：提高负载容量。',
 'ins.layout.mirror': '上下', 'ins.layout.ring': '环绕', 'ins.layout.double': '双环', 'ins.layout.inner': '内环',
 'ins.free.start': '起笔', 'ins.free.size': '字号', 'ins.free.offset': '内外',
 'studio.phase.inscription': '铭环',
 # grammar (ward IV, explore)
 'rule.ins.word': '成词', 'rule.ins.word.desc': '同一字系、以「起」开头、以「合」收尾、中间皆为「承」的词（至少三字）：词中每枚铭字按 ×{w} 计数。',
 'flavor.rule.ins.word': '一个词，就是一次完整的呼吸。',
 'hint.rule.ins.word': '让一个字系的字，从开始一直说到结束。',
 'rule.ins.period': '同律', 'rule.ins.period.desc': '整圈铭文恰由一段至少两字的短句重复 n 次组成，n 等于阵图的旋转对称阶：铭环倍率 ×{v}。',
 'flavor.rule.ins.period': '阵转一周，经文也念完一遍。',
 'hint.rule.ins.period': '阵图转几次回到原样，就把同一句话念几遍。',
 'rule.ins.mirror': '回文', 'rule.ins.mirror.desc': '镜像对称的阵图上，铭文正读反读相同（至少三字、两种铭字）：铭环倍率 ×{v}。',
 'flavor.rule.ins.mirror': '镜子里的人，念的是同一句咒。',
 'hint.rule.ins.mirror': '对称的阵，配一句倒着念也一样的话。',
 'rule.ins.close': '闭环', 'rule.ins.close.desc': '铭文以某字系的「起」开头、以同一字系的「合」结尾（至少四字）：铭环倍率 ×{v}。',
 'flavor.rule.ins.close': '首尾相衔，圈才算画完。',
 'hint.rule.ins.close': '从哪个字系开口，就在哪个字系收声。',
 # research
 'rs.ins': '铭环', 'rs.ins.desc': '在界环外书写铭文（阵图工坊顶栏「铭文」）：+6 铭位，单系上限 +0.3。',
 'flavor.rs.ins': '老派的阵师说，没有铭文的阵只是一张图纸。',
 'rs.ins2': '铭环 · 次章', 'rs.ins2.desc': '+6 铭位，单系上限 +0.2。',
 'rs.ins3': '铭环 · 三章', 'rs.ins3.desc': '+6 铭位，单系上限 +0.15。',
 'rs.ins4': '铭环 · 终章', 'rs.ins4.desc': '+6 铭位，单系上限 +0.15。',
 'rs.ins.layout': '铭文排布', 'rs.ins.layout.desc': '可选择铭文的排布方式：上下、环绕、双环、内环。',
 'rs.ins.free': '铭文校准', 'rs.ins.free.desc': '可自由调整铭文的起笔角度、字号与内外位置。',
 # rewrites
 'up.rw.ins.slots': '改写 · 长铭', 'up.rw.ins.slots.desc': '铭位 +12。',
 'up.rw.ins.cap': '改写 · 铭纹', 'up.rw.ins.cap.desc': '每级单系上限 +0.4。',
 'up.rw.ins.deep': '改写 · 真名', 'up.rw.ins.deep.desc': '单系上限 +1。',
})
# About page
D.update({
 'settings.tab.about': '关于',
 'about.dev': '开发者', 'about.dev.name': '冷筱华',
 'about.made': '共同制作', 'about.made.who': 'Manus（AI 智能体）· 程序、美术、音乐与数值',
 'about.tech': '技术', 'about.tech.list': 'TypeScript · React · SVG · Web Audio',
 'about.support': '支持开发',
 'about.support.body': '《法阵工学》是一款免费的单机网页游戏。如果你喜欢它，欢迎在爱发电赞助，支持后续的章节与更新。',
 'about.sponsor': '在爱发电赞助',
 'flavor.about': '每一座法阵，都始于某人桌上的一张草稿。',
})
# R12 · element familiar
D.update({
 'fam.element': '元灵', 'fam.element.desc': '自动购买元素升级，按所需占存量比例由低到高。点击切换。',
 'star2.aff': '元灵', 'star2.aff.desc': '唤醒使魔元灵：自动购买元素升级。',
})
# R13 · performance mode
D.update({
 'settings.perf': '画面性能', 'settings.perf.auto': '自动', 'settings.perf.full': '完整', 'settings.perf.saver': '节能',
 'settings.perf.help': '节能：背景星尘静止、面板改为实色、常驻动画停在静帧，显著降低 CPU/GPU 占用与风扇噪音。自动：手机与 4 核及以下的设备使用节能，其余使用完整。',
})
# R15 · bulk buy
D.update({
 'up.qty': '购买数量', 'up.qty.max': '最大',
 'up.qty.help': '每次点击价格购买的等级数。×10 / ×100 一次买齐对应等级；最大：买到当前资源用尽。Shift + 点击（触屏长按）总是按最大购买。',
 'up.fill': '购齐', 'up.fill.help': '一键买下本页所有有上限的升级（扩容、加固一类），从最便宜的一级开始，直到买满或资源用尽。',
 'stars.lightAll': '全部点亮', 'stars.lightAll.help': '按价格从低到高，依次点亮本星图中所有买得起的星（先点亮前置星）。',
 'up.shiftHint': 'Shift + 点击：买到资源用尽', 'up.shiftHint.m': '长按：买到资源用尽',
})
D.update({
 'settings.resourceOrder': '资源显示顺序',
 'settings.resourceOrder.reset': '恢复默认',
 'settings.resourceOrder.help': '在导航下方的资源栏拖动手柄调整顺序。调整后自动保存，新出现的资源排在末尾。',
 'settings.resourceOrder.up': '上移{name}',
 'settings.resourceOrder.down': '下移{name}',
})
# Resource bar and per-page panels
D.update({'layout.tools': '绘图工具', 'layout.panel.expand': '展开{name}侧栏', 'layout.panel.collapse': '收起{name}侧栏', 'layout.panel.resize': '调整{name}侧栏宽度', 'layout.panel.resizeHelp': '拖动边缘调整宽度，双击恢复默认；也可用左右方向键调整，Home 恢复默认。', 'resource.bar': '资源栏', 'resource.order.drag': '拖动{name}调整顺序', 'resource.order.help': '拖动手柄调整资源顺序；也可用方向键移动，Home／End 移至首尾。自动保存。', 'resource.order.moved': '{name}已移到第{n}位', 'guide.panel.expand': '先展开{name}侧栏，继续教程操作。', 'settings.resourceOrder.help': '在导航下方的资源栏拖动手柄调整顺序。调整后自动保存，新出现的资源排在末尾。', 'guide.tip.storage': '未被使用的元素会被储存。导航下方的资源栏显示当前储量；未接入其他节点的元素输出会持续积存在这里，供之后使用。', 'guide.tip.storage.m': '未被使用的元素会被储存。顶部资源栏显示当前储量，可左右滑动查看；未接入其他节点的元素输出会持续积存在这里，供之后使用。'})
json.dump(D, open('/home/ubuntu/sigilwright/src/i18n/zh-CN.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(len(D))
