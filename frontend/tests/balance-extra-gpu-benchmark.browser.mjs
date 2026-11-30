import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Real-hardware diagnostic, never an allocation API caller. These inputs are
// synthetic integers, not person identifiers, and benchmark only existing kernels.
const base = process.env.COMPUTE_BENCHMARK_URL || 'http://127.0.0.1:5190';
const output = process.env.COMPUTE_BENCHMARK_OUTPUT || '../Debug/balance-extra-gpu-benchmark.json';
const captured = process.env.COMPUTE_BENCHMARK_FRAMES
  ? JSON.parse(await readFile(process.env.COMPUTE_BENCHMARK_FRAMES, 'utf8')) : undefined;
if (captured) assert.equal(captured.identifiers_exported, false, 'Anonymous frames required');
const report = {
  at: new Date().toISOString(), results: [],
  captured_workload: captured ? {source:captured.source,ranking_calls:captured.ranking_calls,
    rank_pool_size_histogram:captured.rank_pool_size_histogram,summary:captured.summary} : undefined,
  scope: 'Existing numeric worker microbenchmarks; zero allocation or production API calls.',
  limitations: [
    'Lexicographic rank has quadratic comparisons and is capped at 4096 rows. It is not a balance-swap gain calculation.',
    'Nine-component sum accepts larger batches but does not implement balance gain, feasibility, or extra-duty eligibility.',
    'Worker round-trip includes serialization, GPU upload/readback, and CPU parity verification in worker and caller.',
    'These measurements alone cannot establish an end-to-end balancing or extra-duty speedup.'
  ]
};
for (const mode of ['default', 'high-performance']) {
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: chromium.executablePath(),
      args: mode === 'high-performance' ? ['--force-high-performance-gpu'] : [] });
    const page = await browser.newPage();
    await page.route('**/__balance-extra-gpu-benchmark', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Numeric-only real GPU benchmark</title>'
    }));
    await page.goto(base + '/__balance-extra-gpu-benchmark');
    const evidence = await page.evaluate(async ({mode,captured}) => {
      const { ComputeWorker } = await import('/src/compute-device.ts');
      const { cpuRanks, cpuScores } = await import('/src/compute-protocol.ts');
      const worker = new ComputeWorker(mode === 'default' ? 'default' : 'high-performance');
      const median = xs => [...xs].sort((a,b) => a-b)[Math.floor(xs.length/2)];
      try {
        const testStart = performance.now();
        const device = await worker.call('test');
        const cold_device_test_ms = performance.now() - testStart;
        if (device.software || !device.parity) return { mode, device, rejected: 'Software adapter or failed parity; no hardware speed claims.' };
        const cases = [];
        const jobs = [];
        if (captured) {
          for (const input of captured.frames) jobs.push({kernel:'lexicographic',count:input.rows.length,input,source:captured.source});
        } else for (const kernel of ['lexicographic', 'sum-nine']) {
          for (const count of kernel === 'lexicographic' ? [16,64,128,512] : [16,64,128,512,4096,60000]) {
            const rows = Array.from({length:count}, (_,i) => Array.from({length:kernel === 'lexicographic' ? 6 : 9}, (_,j) =>
              kernel === 'lexicographic' ? ((i*31+j*17)%997)-498 : (i*31+j*17)%997));
            const ties = rows.map((_,i) => count-i);
            const input = kernel === 'lexicographic' ? {kernel,version:3,rows,ties} : {rows,ties};
            jobs.push({kernel,count,input,source:'synthetic-numeric-only'});
          }
        }
        for (const {kernel,count,input,source} of jobs) {
            const expected = kernel === 'lexicographic' ? cpuRanks(input) : cpuScores(input);
            const cpu = [], gpu = [], stage = [];
            let first_call_ms;
            for (let iteration=0; iteration<6; iteration++) {
              // Repeat CPU enough times to avoid sub-clock-resolution samples.
              const repeats = count < 1000 ? 100 : 10;
              const cpuStarted = performance.now();
              for (let j=0; j<repeats; j++) {
                if (kernel === 'lexicographic') cpuRanks(input); else cpuScores(input);
              }
              const cpuMs = (performance.now()-cpuStarted)/repeats;
              const gpuStarted = performance.now();
              const result = await worker.call('score', input);
              const gpuMs = performance.now()-gpuStarted;
              if (result.scores.some((score,i) => score !== expected[i])) throw Error('CPU/GPU parity mismatch');
              if (iteration === 0) first_call_ms = gpuMs;
              else {cpu.push(cpuMs);gpu.push(gpuMs);stage.push(result.timings);}
            }
            cases.push({kernel,count,width:input.rows[0].length,source,parity:true,first_call_ms,
              cpu_median_ms:median(cpu),gpu_roundtrip_median_ms:median(gpu),
              gpu_to_cpu_ratio:median(gpu)/Math.max(median(cpu),0.000001),
              warm_samples:gpu.length,stage_timings:stage});
        }
        return {mode,device,cold_device_test_ms,cases};
      } finally { worker.close(); }
    }, {mode,captured});
    assert.equal(evidence.device?.software, false, 'Physical adapter required');
    assert.equal(evidence.device?.parity, true);
    report.results.push(evidence);
  } catch (error) {report.results.push({mode,error:String(error),hardware_verified:false});}
  finally {await browser?.close();}
}
report.hardware_verified = report.results.filter(r => r.cases).length;
await mkdir('../Debug', {recursive:true});
await writeFile(output, JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({output,hardware_verified:report.hardware_verified,
  results:report.results.map(r => ({mode:r.mode,vendor:r.device?.vendor,error:r.error,
    cold_device_test_ms:r.cold_device_test_ms,cases:r.cases?.map(({kernel,count,cpu_median_ms,gpu_roundtrip_median_ms,gpu_to_cpu_ratio}) =>
      ({kernel,count,cpu_median_ms,gpu_roundtrip_median_ms,gpu_to_cpu_ratio}))}))},null,2));
if (!report.hardware_verified) process.exitCode=1;
