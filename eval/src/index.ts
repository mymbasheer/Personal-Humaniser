import os from 'node:os';
import { runEval, type CliStrength, type EvalCliOptions } from './runEval.ts';

function parseArgs(argv: string[]): EvalCliOptions {
  let provider = 'mock';
  let strength: CliStrength = 'medium';
  let machine = os.hostname();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--provider' && next) {
      provider = next;
      i += 1;
    } else if (arg === '--strength' && (next === 'light' || next === 'medium' || next === 'strong')) {
      strength = next;
      i += 1;
    } else if (arg === '--machine' && next) {
      machine = next;
      i += 1;
    }
  }

  return { provider, strength, machine, writeReport: true };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const result = await runEval(options);
  console.log(`Evaluation complete. Report written to: ${result.reportPath ?? 'none'}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
