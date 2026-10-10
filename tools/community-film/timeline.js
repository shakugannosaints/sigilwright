/* File names are internal provenance. Only explicit displayTitle values enter the film. */
window.FILM = Object.freeze({
  width: 1920, height: 1080, fps: 30, duration: 75,
  background: '#0b0e1a', ink: '#e8c47a', guide: '#6fe3ff',
  contributors: ['时系', '柒彩陆芒星', '小郑', 'FrokKILLET'],
  scenes: [
    { id: 'title', start: 0, end: 5, mode: 'title', review: [0, 3.5] },
    { id: 'simple', start: 5, end: 10, mode: 'build', file: 'xz烙饼1.txt', review: [5.7, 8.7] },
    { id: 'nested', start: 10, end: 16, mode: 'nested', file: 'Sigilwright-阵图 67.txt', review: [11.2, 14.8] },
    { id: 'hollow', start: 16, end: 21, mode: 'hollow', file: 'Sigilwright-e60.txt', review: [16.8, 19.7] },
    { id: 'spindle', start: 21, end: 26, mode: 'spindle', file: 'sigilwright-design-陀螺.txt', review: [22.4, 25.0] },
    { id: 'flower', start: 26, end: 31, mode: 'flower', file: 'sigilwright-design-1791360796077.txt', review: [26.7, 29.7] },
    { id: 'sun', start: 31, end: 36, mode: 'sun', file: 'Sigilwright-阵图 51.txt', review: [32.2, 35.1] },
    { id: 'dense', start: 36, end: 41, mode: 'dense', file: '玄e11.txt', review: [37.6, 40.2] },
    { id: 'sentries', start: 41, end: 49, mode: 'sentries', file: 'Sigilwright-三柱.txt', displayTitle: '三柱', review: [42.8, 45.9, 48.2] },
    { id: 'lucky', start: 49, end: 58, mode: 'lucky', file: 'Sigilwright-幸运星.txt', displayTitle: '幸运星', review: [50.0, 54.3, 57.3] },
    { id: 'thanks', start: 58, end: 63, mode: 'thanks', review: [60.5] },
    { id: 'badapple', start: 63, end: 75, mode: 'badapple', displayTitle: 'Bad Apple', sourceStart: 50, review: [63.5, 65.8, 69.5, 74.1, 74.9666667] },
  ],
});
