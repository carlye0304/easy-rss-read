import { Hono } from 'hono'
import { artPatchSchema, artQuerySchema, prefsEditSchema, rssInputSchema } from '@easy-rss/shared'
import { listArticles, listFeeds, patchArticle } from '@/domains/feeds/application/articles'
import { editPrefs, readPrefs } from '@/domains/feeds/application/prefs'
import { readConfig } from '@/domains/feeds/application/rss-config'
import { connectRss, syncFeeds } from '@/domains/feeds/application/sync'
import { viewArticle } from '@/flows/article-view'
import { readBody, readId, readQuery } from '@/routes/body'

const ID_PARAM = 'id'

export const feedRoutes = new Hono()

feedRoutes.get('/feeds', (ctx) => ctx.json(listFeeds()))

feedRoutes.post('/feeds/sync', async (ctx) => ctx.json(await syncFeeds(Date.now())))

feedRoutes.get('/feeds/config', (ctx) => ctx.json(readConfig()))

feedRoutes.post('/feeds/config', async (ctx) => {
  const input = await readBody(ctx, rssInputSchema)
  await connectRss(input, Date.now())
  return ctx.json(readConfig())
})

feedRoutes.get('/articles', (ctx) => ctx.json(listArticles(readQuery(ctx, artQuerySchema))))

feedRoutes.get('/articles/:id', (ctx) => ctx.json(viewArticle(readId(ctx, ID_PARAM), Date.now())))

feedRoutes.patch('/articles/:id', async (ctx) => {
  const patch = await readBody(ctx, artPatchSchema)
  return ctx.json(patchArticle(readId(ctx, ID_PARAM), patch, Date.now()))
})

feedRoutes.get('/prefs', (ctx) => ctx.json(readPrefs(Date.now())))

feedRoutes.patch('/prefs', async (ctx) => {
  const edit = await readBody(ctx, prefsEditSchema)
  return ctx.json(editPrefs(edit, Date.now()))
})
