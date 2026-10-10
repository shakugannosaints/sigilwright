import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { project, generated, output, filmName, run, dirs } from './common.mjs';

await dirs();
const destination = path.join(output, '镜头工程');
await fs.mkdir(destination, { recursive: true });
const files = ['index.html', 'film.css', 'film.js', 'timeline.js', 'common.mjs', 'prepare.mjs', 'prepare-fonts.py',
  'audio.mjs', 'render.mjs', 'verify.mjs', 'playback.mjs', 'package.mjs', 'package.json', 'README.md', '导演稿.md', 'direction-approved.md'];
for (const file of files) await fs.copyFile(path.join(project, file), path.join(destination, file));
await fs.cp(generated, path.join(destination, 'generated'), { recursive: true });
const walk = async directory => {
  const items = await fs.readdir(directory, { withFileTypes: true });
  return (await Promise.all(items.map(i => i.isDirectory() ? walk(path.join(directory, i.name)) : path.join(directory, i.name)))).flat();
};
const manifest = [];
for (const file of await walk(destination)) {
  if (path.basename(file) === 'manifest.json') continue;
  const content = await fs.readFile(file);
  manifest.push({ file: path.relative(destination, file).replaceAll('\\', '/'), bytes: content.length,
    sha256: crypto.createHash('sha256').update(content).digest('hex') });
}
await fs.writeFile(path.join(destination, 'manifest.json'), JSON.stringify(manifest, null, 2));
const archive = path.join(output, `${filmName}-镜头工程.zip`);
await run('python', ['-c', 'import pathlib,sys,zipfile; root=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED,compresslevel=6); [z.write(p,p.relative_to(root.parent)) for p in root.rglob("*") if p.is_file()]; z.close(); check=zipfile.ZipFile(sys.argv[2]); assert check.testzip() is None; print(len(check.infolist()))', destination, archive], { echo: true });
const verification = JSON.parse(await fs.readFile(path.join(output, '验收/verification.json'), 'utf8'));
const instruction = `已完成：${verification.duration}秒 / 1920×1080 / 30fps / H.264 + AAC。\n\n本版删除原26–31秒的“阵图56”，余下八件投稿依次展示，Bad Apple保留最后12秒。\n\n成片：${filmName}.mp4\n封面：${filmName}-封面.png\n镜头工程：镜头工程文件夹及同名ZIP，附有完整可修改源文件、原生SVG、原稿分享码和音频。\n\n实际测量：${verification.integratedLufs} LUFS，真峰 ${verification.truePeakDbtp} dBTP；Bad Apple结尾约 ${verification.badAppleLufs} LUFS。\n${verification.frames}帧，音视频解码检查通过；结尾之外无意外黑场。\n\n署名：时系、柒彩陆芒星、小郑、FrokKILLET。\n\n预览：进入镜头工程文件夹，运行 node render.mjs --serve，再打开输出的本地地址。\n重渲：参见镜头工程/README.md。\n`;
await fs.writeFile(path.join(output, '交付说明.txt'), instruction);
console.log(JSON.stringify({ archive, files: manifest.length + 1, bytes: (await fs.stat(archive)).size }));
