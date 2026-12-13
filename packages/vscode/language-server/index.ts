import { createConnection, createServer, createSimpleProject } from '@volar/language-server/node'
import { slidevLanguagePlugin } from './languagePlugin'
import { create as createPrettierService } from './prettierService'
import { UPDATE_PROJECT_ROOTS_NOTIFICATION } from './protocol'
import { createSnippetService } from './snippetService'
import { create as createYamlService } from './volar-service-yaml'

const connection = createConnection()
const server = createServer(connection)

let snippetProjectRoots: Record<string, string> = {}

connection.onNotification(UPDATE_PROJECT_ROOTS_NOTIFICATION, (roots?: Record<string, string>) => {
  snippetProjectRoots = roots ?? {}
})

connection.onInitialize((params) => {
  snippetProjectRoots = params.initializationOptions?.snippetProjectRoots ?? {}
  return server.initialize(
    params,
    createSimpleProject([slidevLanguagePlugin]),
    [
      createYamlService({
        getLanguageSettings() {
          return {
            completion: true,
            customTags: [],
            format: false,
            hover: true,
            isKubernetes: false,
            validate: true,
            yamlVersion: '1.2',
            parentSkeletonSelectedFirst: false,
            disableDefaultProperties: true,
            schemas: [
              {
                priority: 3,
                fileMatch: ['volar-embedded-content://frontmatter_0/**/*.md'],
                uri: (new URL('../schema/headmatter.json', import.meta.url)).toString(),
              },
              {
                priority: 2,
                fileMatch: ['volar-embedded-content://**/*.md'],
                uri: (new URL('../schema/frontmatter.json', import.meta.url)).toString(),
              },
            ],
          }
        },
      }),
      createPrettierService(),
      createSnippetService(() => snippetProjectRoots),
    ],
  )
})

connection.onInitialized(server.initialized)

connection.onShutdown(server.shutdown)

connection.listen()
