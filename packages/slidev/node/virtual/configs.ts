import type { VirtualModuleTemplate } from './types'
import { isString } from '@antfu/utils'
import { getSlideTitle, sharedMd } from '../commands/shared'
import { resolveFrontmatterBaseUrl } from '../utils'

export const templateConfigs: VirtualModuleTemplate = {
  id: '/@slidev/configs',
  getContent({ data, remote, base }) {
    const config = resolveFrontmatterBaseUrl({
      ...data.config,
      remote: Boolean(remote),
      slidesTitle: getSlideTitle(data),
    }, base)

    if (isString(config.info))
      config.info = sharedMd.render(config.info)

    return `export default ${JSON.stringify(config)}`
  },
}
