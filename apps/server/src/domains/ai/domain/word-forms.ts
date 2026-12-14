const PAIR_SEP = ':'
const WORD_SPLIT_RE = /\s+/

// 不规则词形 → 原形
const IRREGULAR_TEXT = `
am:be is:be are:be was:be were:be been:be being:be
has:have had:have having:have does:do did:do done:do doing:do
goes:go went:go gone:go made:make got:get gotten:get gave:give given:give
took:take taken:take came:come saw:see seen:see knew:know known:know
thought:think told:tell said:say found:find felt:feel left:leave kept:keep
began:begin begun:begin brought:bring bought:buy built:build caught:catch
chose:choose chosen:choose drew:draw drawn:draw drove:drive driven:drive
ate:eat eaten:eat fell:fall fallen:fall flew:fly flown:fly forgot:forget
forgotten:forget grew:grow grown:grow held:hold hid:hide hidden:hide
led:lead lent:lend lost:lose meant:mean met:meet paid:pay ran:run
rose:rise risen:rise sold:sell sent:send shown:show shook:shake shaken:shake
spoke:speak spoken:speak spent:spend stood:stand stole:steal stolen:steal
struck:strike taught:teach tore:tear torn:tear threw:throw thrown:throw
understood:understand woke:wake woken:wake wore:wear worn:wear won:win
wrote:write written:write sought:seek fought:fight slept:sleep swept:sweep
dealt:deal heard:hear laid:lay lain:lie lay:lie ridden:ride rode:ride
rang:ring rung:ring sang:sing sung:sing sank:sink sunk:sink swam:swim
became:become overcame:overcome undertook:undertake undertaken:undertake
withdrew:withdraw withdrawn:withdraw arose:arise arisen:arise
children:child men:man women:woman people:person mice:mouse feet:foot
teeth:tooth geese:goose data:data criteria:criterion phenomena:phenomenon
analyses:analysis hypotheses:hypothesis theses:thesis crises:crisis
indices:index matrices:matrix vertices:vertex appendices:appendix
better:good best:good worse:bad worst:bad more:many most:many less:little
least:little further:far farther:far
`

// 不需要还原的常见原形（含以 s/ing/ed 结尾但本身就是原形的词）
const BASE_TEXT = `
this thus is has was its his hers yours ours theirs us bus gas plus yes
news always perhaps towards afterwards besides whereas series species
lens chaos physics mathematics economics ethics robotics analytics statistics
during morning evening nothing something anything everything thing string
bring king ring spring sing wing ceiling meaning wedding
need speed seed feed bleed breed indeed proceed exceed succeed hundred
sacred naked wicked embed bed red shed
open happen listen threaten deepen strengthen
monitor color favor honor behavior error factor vector tensor sensor
cause focus status bonus campus virus corpus census
less unless across process access address success class glass pass
`

// 以 e 结尾的常见动词：stem+e 命中这里就选它（making → make）
const E_VERBS_TEXT = `
use make take create provide include require improve reduce produce
introduce compare describe define decide continue achieve receive believe
generate evaluate translate update estimate operate integrate validate
indicate demonstrate illustrate calculate communicate investigate motivate
compute execute distribute contribute attribute
come become give live move prove remove solve involve save share care
store score explore ignore restore compare declare prepare
write invite unite combine define refine determine examine imagine
change challenge manage encourage engage emerge merge converge diverge
argue issue value rescue pursue tune fine-tune
close choose lose raise release increase decrease purchase phase
hope type scope cope shape escape
rate state relate debate create sate
serve observe deserve reserve preserve
note vote quote promote
leave believe arrive drive derive thrive
scale enable handle sample tackle settle struggle simple
measure capture feature configure secure ensure assure figure
acquire inspire desire retire fire hire
analyze optimize organize recognize realize summarize visualize minimize
maximize prioritize emphasize characterize
place replace trace face race space
judge bridge knowledge
agree free
`

// 形容词原形：-er/-est 只在还原结果属于这里时才采用（避免 computer → compute）
const ADJ_TEXT = `
fast slow large small big high low long short easy hard early late new old
great strong weak deep wide cheap smart simple close few broad clear safe
wise hot cold warm cool rich poor young near quick tight loose dense sparse
bright dark light heavy thin thick fine rare common happy busy dirty clean
`

export const IRREGULAR: ReadonlyMap<string, string> = new Map(_pairs(IRREGULAR_TEXT))
export const BASE_WORDS: ReadonlySet<string> = new Set(_words(BASE_TEXT))
export const E_VERBS: ReadonlySet<string> = new Set(_words(E_VERBS_TEXT))
export const ADJECTIVES: ReadonlySet<string> = new Set(_words(ADJ_TEXT))

function _words(text: string): string[] {
  return text.trim().split(WORD_SPLIT_RE)
}

function _pairs(text: string): [string, string][] {
  return _words(text).map((pair) => {
    const [form = '', base = ''] = pair.split(PAIR_SEP)
    return [form, base]
  })
}
