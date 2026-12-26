import { RELEASE_115 } from './release115'

const hover = ['减少悬停时的重绘', '视角不变时会复用画布，减少整帧复制和滤镜处理，保留高亮和提示。常规绘制已通过验证，Firefox 上的改善程度还需复测。'] as const
const fontSize = ['独立字号设置', '字号可选 100%、115%、130%、150%，调整后立即生效并保存。研究页、蓝图和手机界面也会随字号调整排版。'] as const
const geometry = ['几何判定修复', '修正了和声判定的边界舍入误差、误生成的间隙核和轮廓近乎重合时的共点误判。间隙衍生核不参与重叠减益。旧图的品质、负载和产出可能会重算，已有发现和权益都会保留。'] as const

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
      ['保存前后变化栏', '工坊可展开查看新增或消失的加成，以及数量和倍率变化。悬停或点击会高亮相关结构，已删除的部分用虚线标出。'],
      ['子阵显示与术语', '工坊、缩略图和分享界面使用相同的子阵展开规则。研究和帮助中的术语统一为生成阵、增幅阵、阵位和负载等。'],
    ] },
    { id: 'stars', title: '星图', icon: 'star', items: [
      ['星图键盘导航', '用键盘选择星位时，金色圆环会标出当前焦点。'],
    ] },
  ],
} as const
