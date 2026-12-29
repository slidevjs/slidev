import { parseTimeString } from './timestring'

export interface TimesplitInput {
  no: number
  timesplit: string
  title?: string
}

export interface TimesplitOutput {
  timestampStart: number
  timestampEnd: number
  noStart: number
  noEnd: number
  title?: string
}

export function parseTimesplits(inputs: TimesplitInput[]): TimesplitOutput[] {
  let ts = 0
  const outputs: TimesplitOutput[] = []
  let current: TimesplitOutput = {
    timestampStart: ts,
    timestampEnd: ts,
    noStart: 0,
    noEnd: 0,
    title: '[start]',
  }
  outputs.push(current)
  for (const input of inputs) {
    let time
    try {
      if (typeof input.timesplit !== 'string' || !input.timesplit.replace(/^\+/, '').trim())
        throw new TypeError('Expected a time string')
      time = parseTimeString(input.timesplit)
    }
    catch (error) {
      throw new TypeError(`Invalid timesplit on slide ${input.no}: ${error}`)
    }
    const end = time.relative
      ? ts + time.seconds
      : time.seconds
    if (!Number.isFinite(end))
      throw new TypeError(`Invalid timesplit on slide ${input.no}: ${input.timesplit}`)
    if (end < ts)
      throw new Error(`Timesplit on slide ${input.no} ends at ${end}s before the previous target at ${ts}s`)
    current.timestampEnd = end
    current.noEnd = input.no
    if (input.title) {
      current.title = input.title
    }
    ts = end
    current = {
      timestampStart: end,
      timestampEnd: end,
      noStart: input.no,
      noEnd: input.no,
    }
    outputs.push(current)
  }
  return outputs
}
