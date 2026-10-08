import { RELEASE_115 } from './release115'

const hover = ['悬停绘制减负', '同视角复用画布，减少整帧复制和滤镜，保留高亮与提示。通用绘制验证通过，Firefox 改善仍待复测。'] as const
const fontSize = ['独立字号设置', '可选 100%、115%、130%、150%，即时生效并保存偏好；研究、蓝图及手机排版同步适配。'] as const
const geometry = ['几何判定修复', '修复和声边界舍入误差、虚假间隙核和近重合轮廓的共点误判。间隙衍生核不参与重叠减益。旧图的品质、负载或产出可能重新计算，已有发现与权益保留。'] as const

export const RELEASE_116 = {
  version: '0.1.1.6',
  tags: ['悬停优化', '字号设置', '几何修正'],
  title: '0.1.1.6 更新 · 绘图与可读性',
  date: '2026.10.08',
  intro: '法师们发现了会给魔法阵带来卡顿的异世界火焰狐狸，并且试着解决了问题。',
  noticeTitle: RELEASE_115.noticeTitle,
  notice: RELEASE_115.notice,
  community: '609375590',
  sections: [
    { id: 'digest', title: '省流版', icon: 'star', items: [hover, fontSize, geometry] },
    { id: 'editing', title: '工坊与显示', icon: 'save', items: [
      ['保存前后变化栏', '工坊可展开查看加成新增、消失、数量与倍率变化，悬停或点击高亮相关结构；删除的内容以旧版虚线叠显。'],
      ['子阵显示与术语', '统一工坊、缩略图和分享中的子阵展开规则；研究与帮助统一使用生成阵、增幅阵、阵位和负载等称呼。'],
    ] },
    { id: 'stars', title: '星图', icon: 'star', items: [
      ['星图旋律彩蛋', '小星星彩蛋新增星芒、流星和光环，适配省电与减少动态；键盘焦点显示金色圆环。'],
    ] },
  ],
} as const
