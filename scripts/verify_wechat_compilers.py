"""Verify native WXML/WXSS syntax using the user's installed Tencent tools.

This does not start the simulator, authorize an AppID, preview, or upload.
"""
from pathlib import Path
import argparse, hashlib, json, subprocess, os

parser=argparse.ArgumentParser()
parser.add_argument('--tool-root',default='E:/微信web开发者工具')
parser.add_argument('--output',default='artifacts/wechat-20261101')
args=parser.parse_args()
root=Path(__file__).resolve().parents[1]
project=root/'miniprogram'
output=root/args.output
output.mkdir(parents=True,exist_ok=True)
compiler=Path(args.tool_root)/'resources/app.asar.unpacked/node_modules/wcc-exec'
pages=sorted(p.relative_to(project).as_posix() for p in project.glob('pages/**/*.wxml'))
styles=sorted(p.relative_to(project).as_posix() for p in project.rglob('*.wxss'))
checks=[]
for executable,files,target in [('wcc.exe',pages,'wxml.compiled.js'),('wcsc.exe',styles,'wxss.compiled.js')]:
    binary=compiler/executable
    if not binary.is_file():
        raise SystemExit(f'Compiler not installed: {binary}')
    target_relative=os.path.relpath(output/target,project).replace('\\','/')
    result=subprocess.run([str(binary),'-o',target_relative,*files],cwd=project,capture_output=True)
    check=dict(compiler=executable,exitCode=result.returncode,files=files,
               output=(output/target).relative_to(root).as_posix(),
               stdout=result.stdout.decode('utf-8',errors='replace'),
               stderr=result.stderr.decode('utf-8',errors='replace'))
    checks.append(check)
    if result.returncode:
        print(json.dumps(check,ensure_ascii=False))
        raise SystemExit(result.returncode)
    artifact=output/target
    assert artifact.stat().st_size>0
    check['bytes']=artifact.stat().st_size
    check['sha256']=hashlib.sha256(artifact.read_bytes()).hexdigest()
report=dict(verification='Tencent bundled native WXML and WXSS compilers',
            checks=checks,fullIdeRuntimeVerified=False,simulatorVerified=False,
            deviceVerified=False,appIdVerified=False,
            sourceHashes={p:hashlib.sha256((project/p).read_bytes()).hexdigest() for p in pages+styles})
(output/'native-compiler-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))
