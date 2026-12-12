import { FetchHttpClient } from '@crawlee/http-client'
import { Configuration, Dataset, HttpCrawler, log, Sitemap, LogLevel, serviceLocator } from 'crawlee'
import { readFile } from 'fs/promises'
import pick from 'lodash/pick.js'
import { router } from './routes.js'

const contextKeys = [
  'minConcurrency',
  'maxConcurrency',
  'maxRequestRetries',
  'maxRequestsPerCrawl',
  'navigationTimeoutSecs'
] as const
const configKeys = [
  'persistStorage',
  'purgeOnStart'
] as const
const configContents = await readFile('./config.json', 'utf-8')
const config: Record<string, any> = JSON.parse(configContents)

// Init the configuration.
const crawlerContext: Pick<typeof config, typeof contextKeys[number]> = pick(config, contextKeys)
const crawlerConfig: Pick<typeof config, typeof configKeys[number]> = pick(config, configKeys)

// Configuration is immutable in Crawlee v4, so replace the global instance.
serviceLocator.setConfiguration(new Configuration({
  ...crawlerConfig,
  logLevel: LogLevel.DEBUG
}))

const crawler = new HttpCrawler({
  ...crawlerContext,
  maxRequestsPerCrawl: crawlerContext.maxRequestsPerCrawl === null ? undefined : crawlerContext.maxRequestsPerCrawl,

  // Use the native fetch client (HTTP/1.1) rather than the default impit client,
  // to prevent HTTP/2 GOAWAY and REFUSED_STREAM multiplexing issues.
  httpClient: new FetchHttpClient(),

  requestHandler: router,
  failedRequestHandler ({ request }, err) {
    log.warning(`Request ${request.url} failed!`)
    log.warning(String(err))
  },

  additionalMimeTypes: ['*/*']
})

// Also scrape from the sitemap, if given.
if (config.sitemap !== undefined && config.sitemap !== null) {
  const { urls } = await Sitemap.load(config.sitemap)
  for (const url of urls) {
    log.info('enqueueing new URL from sitemap', { url })
    await crawler.addRequests([url])
  }
}

// Run the crawler.
await crawler.run(config.startUrls)

// Export to CSV and/or JSON, if specified.
if (config.csvExport !== undefined && config.csvExport !== null) {
  await Dataset.exportToCSV(config.csvExport)
}
if (config.jsonExport !== undefined && config.jsonExport !== null) {
  await Dataset.exportToJSON(config.jsonExport)
}
