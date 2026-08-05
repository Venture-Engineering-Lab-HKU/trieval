#!/usr/bin/env node
import fs from 'fs/promises'

function parseArgs(argv) {
  const options = {
    url: 'http://localhost:3000/api/dev/evaluation-lab',
    paths: [],
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--url' && next) {
      options.url = next
      index += 1
    } else if (arg === '--path' && next) {
      options.paths.push(next)
      index += 1
    } else if (arg === '--dir' && next) {
      options.directory = next
      index += 1
    } else if (arg === '--provider' && next) {
      options.provider = next
      index += 1
    } else if (arg === '--mode' && next) {
      options.mode = next
      index += 1
    } else if (arg === '--judge-count' && next) {
      options.judge_count = Number(next)
      index += 1
    } else if (arg === '--runs' && next) {
      options.runs_per_file = Number(next)
      index += 1
    } else if (arg === '--max-files' && next) {
      options.max_files = Number(next)
      index += 1
    } else if (arg === '--max-text-chars' && next) {
      options.max_text_chars = Number(next)
      index += 1
    } else if (arg === '--out' && next) {
      options.out = next
      index += 1
    } else if (arg === '--help') {
      options.help = true
    }
  }

  return options
}

function usage() {
  console.log(`Usage:
  pnpm --dir apps/web run evaluation:lab -- [options]

Options:
  --url <url>              API URL. Default: http://localhost:3000/api/dev/evaluation-lab
  --dir <path>             Directory of PDFs. Default is the pitch workspace downloads folder.
  --path <path>            Specific PDF path. Repeat for multiple files.
  --mode <mode>            pitch or infographic. Default: pitch.
  --provider <provider>    openai-gpt-oss-120b, qwen-qwen3-32b, openai-gpt4o, etc.
  --judge-count <n>        Judges per panel. Default: 3.
  --runs <n>               Fresh panels per file. Default: 2.
  --max-files <n>          Limit number of PDFs.
  --max-text-chars <n>     Limit extracted text chars per PDF.
  --out <path>             Save full JSON report.

Example:
  pnpm --dir apps/web run evaluation:lab -- --provider openai-gpt-oss-120b --max-files 2 --runs 2 --out reports/evaluation-lab/evaluation-lab-report.json`)
}

function printSummary(report) {
  console.log(`provider=${report.provider} judge_count=${report.judge_count} runs_per_file=${report.runs_per_file}`)

  for (const file of report.files || []) {
    console.log(`\n${file.name} (${file.text_chars} chars)`)
    if (!file.runs?.length) {
      console.log('  no runs: PDF had too little extractable text')
      continue
    }

    for (const run of file.runs) {
      const flagText = run.flags?.length ? ` flags=${run.flags.length}` : ''
      console.log(
        `  run ${run.run_index}: overall mean=${run.overall_stats.mean} range=${run.overall_stats.range} std=${run.overall_stats.stdDev}${flagText}`
      )

      for (const [metricId, stats] of Object.entries(run.criterion_stats || {})) {
        const marker = stats.compressed ? ' compressed' : ''
        console.log(
          `    ${metricId}: mean=${stats.mean} range=${stats.range} std=${stats.stdDev} uniqueRounded=${stats.uniqueRounded}${marker}`
        )
      }
    }
  }

  if (report.cross_file_flags?.length) {
    console.log('\nCross-file flags:')
    for (const flag of report.cross_file_flags) {
      console.log(`  - ${flag}`)
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    usage()
    return
  }

  const body = {
    provider: options.provider,
    mode: options.mode,
    directory: options.directory,
    paths: options.paths.length ? options.paths : undefined,
    judge_count: options.judge_count,
    runs_per_file: options.runs_per_file,
    max_files: options.max_files,
    max_text_chars: options.max_text_chars,
  }

  const response = await fetch(options.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const text = await response.text()
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new Error(`Non-JSON response (${response.status}): ${text.slice(0, 500)}`)
  }

  if (!response.ok) {
    throw new Error(payload.error || `Evaluation lab failed with ${response.status}`)
  }

  printSummary(payload)

  if (options.out) {
    await fs.writeFile(options.out, JSON.stringify(payload, null, 2))
    console.log(`\nSaved ${options.out}`)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
