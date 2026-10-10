/* File names are internal provenance. Only explicit displayTitle values enter the film. */
window.FILM = Object.freeze({
  width: 1920, height: 1080, fps: 30, duration: 70,
  background: '#0b0e1a', ink: '#e8c47a', guide: '#6fe3ff',
  contributors: ['时系', '柒彩陆芒星', '小郑', 'FrokKILLET'],
  scenes: [
    { id: 'title', start: 0, end: 5, mode: 'title', review: [0, 3.5] },
    { id: 'simple', start: 5, end: 10, mode: 'build', file: 'xz烙饼1.txt', review: [5.7, 8.7] },
    { id: 'nested', start: 10, end: 16, mode: 'nested', file: 'Sigilwright-阵图 67.txt', review: [11.2, 14.8] },
    { id: 'hollow', start: 16, end: 21, mode: 'hollow', file: 'Sigilwright-e60.txt', review: [16.8, 19.7] },
    { id: 'spindle', start: 21, end: 26, mode: 'spindle', file: 'sigilwright-design-陀螺.txt', review: [22.4, 25.0] },
    { id: 'sun', start: 26, end: 31, mode: 'sun', file: 'Sigilwright-阵图 51.txt', review: [26.2, 27.2, 30.1] },
    { id: 'dense', start: 31, end: 36, mode: 'dense', file: '玄e11.txt', review: [32.6, 35.2] },
    { id: 'sentries', start: 36, end: 44, mode: 'sentries', file: 'Sigilwright-三柱.txt', displayTitle: '三柱', review: [37.8, 40.9, 43.2] },
    { id: 'lucky', start: 44, end: 53, mode: 'lucky', file: 'Sigilwright-幸运星.txt', displayTitle: '幸运星', review: [45.0, 49.3, 52.3] },
    { id: 'thanks', start: 53, end: 58, mode: 'thanks', review: [55.5] },
    { id: 'badapple', start: 58, end: 70, mode: 'badapple', displayTitle: 'Bad Apple', sourceStart: 50, review: [58.5, 60.8, 64.5, 69.1, 69.9666667] },
  ],
});
