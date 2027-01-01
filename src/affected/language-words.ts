// Reserved words and the built-in names everybody uses, in the languages whose comments are
// recognised. Words under four characters are left out: they are never names.
const WORDS = `
abstract accessor actual alias align alignas alignof allowed alter annotation anyopaque argc
argv arguments array assert associatedtype asserts async auto await become begin between bigint
bool boolean break byte bytes case cast catch chan char charset class clone cobegin column
commit companion concept const consteval constexpr constinit constraint constructor contextual
continue contract copy covariant crate create crossinline cursor database debugger declare
decltype default defer define deinit delegate delete deriving descending distinct double dynamic
each echo elif else elseif elsif encoding endif enum ensure esac eval event except exception
exec exit expect explicit export extends extension extern external fallthrough false fileprivate
final finally fixed float fold foreach foreign friend from func function generated global goto
grant group guard having hiding identifier immutable impl implements implicit import include
index indirect infer infix init inline inner inout insert instance instanceof int8 integer
interface internal into intrinsic join keyof lambda lateinit lazy left lemma limit local lock
long loop macro match method mixin module mutable mutating namespace native never next noexcept
noinline nonisolated nonlocal nonmutating none null nullptr number numeric object offset only
opaque open operator optional order outer override package packed params pass perform precedence
precision primary print private procedure prop property protected protocol public pure qualified
raise range readonly record recur redo reference references register reified reinterpret repeat
require required requires rescue restrict retry return returning right rollback root satisfies
sealed select self sender setof short signed sizeof some source stackalloc static strictfp
string struct subscript super suspend switch symbol synchronized table tailrec template then
this thread throw throws trait transaction transient trigger true truncate type typealias
typedef typeid typename typeof typeset undefined uint union unique unit unknown unless unsafe
unsigned until update using vararg varchar virtual void volatile weak when where while with
without yield

Array ArrayBuffer AssertionError AttributeError BaseException BigDecimal BigInt Boolean Buffer
Byte Callable Char Character Class Collection Comparable Console DataView Date DateTime Decimal
Dictionary Double Enum Error EvalError Exception False FileNotFoundError Float Float32Array
Float64Array Function Generator Hash HashMap HashSet ImportError IndexError Infinity Int16Array
Int32Array Int8Array Integer Intl IOError Iterable Iterator JSON KeyError LinkedList List Long
Match Math Module NameError None NotImplementedError Nothing Null Number Object Option Optional
OSError Pair Partial Path Pick Promise Proxy RangeError Readonly ReadonlyArray Record Reflect
RegExp Result RuntimeError Self Sequence Short Some StopIteration String StringBuilder Symbol
SyntaxError System Thread Throwable Time True Tuple Type TypeError Uint16Array Uint32Array
Uint8Array Union Unit URIError ValueError Vector Void WeakMap WeakSet

append apply bind call ceil charAt charCodeAt chomp clear close concat console contains count
dict each_with_index endsWith entries enumerate equals every extend fetch fill filter find
findIndex first flat flatMap floor format freeze fromEntries fromkeys getattr get_class getClass
getOrDefault getOrElse hasattr hash hashCode hasOwnProperty includes indexOf input inspect
isArray isEmpty isinstance issubclass items iter keys last lastIndexOf length listOf lower
lowercase main make mapOf merge mutableListOf mutableMapOf mutableSetOf name ones panic parse
parseFloat parseInt preventDefault printf println process prototype push puts pytest read
readline reduce reject remove repr require_once require_relative resolve reverse round setattr
setInterval setOf setTimeout shift size slice sort sorted sourced split sprintf startsWith
stderr stdin stdout strconv strlen strings strip substr substring test toList toLowerCase
toString toUpperCase trim trimEnd trimStart tuple unshift upper uppercase value valueOf values
vector window document write attr attr_accessor attr_reader attr_writer each_pair elements empty
exists describe assertEquals assertEqual assertTrue assertFalse raises self__ __init__ __main__
__name__ __str__ __repr__ __proto__ __dirname __filename __file__ __class__ __dict__ __all__

usize isize uint8 uint16 uint32 uint64 int16 int32 int64 float32 float64 size_t ssize_t uint8_t
uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t wchar_t nullptr_t

error errors args kwargs rune iota recover complex complex64 complex128 uintptr imag real
staticmethod classmethod dataclass frozenset bytearray memoryview globals locals reversed
callable Override Nullable Deprecated Throws unwrap isset unset endforeach endwhile include_once
exports localStorage HTMLElement malloc calloc memcpy memset ifdef ifndef pragma NULL proc
`;

export const LANGUAGE_WORDS: ReadonlySet<string> = new Set(WORDS.split(/\s+/).filter(Boolean));
