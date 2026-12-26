# Fáze 2B.2 – Návrh ke schválení

Dosavadní manuální hledání v kódu používá zemi, počet a stránkování; text zatím neposílá. Přepínač aplikace nyní nabízí cs, en, sk, de a pl. Vícejazyčné hledání proto navrhuji oddělit od dostupnosti úplného překladu rozhraní.

## Navržený rozsah
1. Rozšířit stávající zabezpečené hledání o textový dotaz, bez druhého katalogu a bez nové paralelní vyhledávací cesty. Zachovat přesný počet, stránkování, aktivní nabídky, chráněné karty a společné odemykání.
2. Zavést jeden verzovaný slovník se společnými identifikátory zemí, profesí a kategorií. Země budou mít stabilní kódy; profese vlastní identifikátory, nikoli názvy závislé na jazyce. Aliasové záznamy budou pokrývat cs/en/sk/de/hu/uk/ro/pl a půjdou doplňovat bez přepisování hledání. První profesní slovník bude výslovně omezený na běžné profese.
3. Na serveru sjednotit velikost písmen a diakritiku; zachovat ukrajinskou cyrilici. Země rozpoznávat po slovech a známých tvarech, nikoli neomezenými podřetězci. Explicitní filtr země a rozpoznanou zemi kombinovat jako průnik, ne potichu přepisovat výběr. Více rozpoznaných zemí vyhodnotit jako více možných cílových zemí.
4. Hledat v dostupných původních i přeložených názvech. Použít indexované hledání a rozšíření známých profesních synonym, nikoli AI překlad každého dotazu. Neznámé termíny hledat jako text; nepřidávat fiktivní shodu ani tvrzení o úplné znalosti jazyka.
5. Přidat pouze textové pole a nezbytné popisky do stávajícího katalogu. Všechny nové texty uložit přes i18n; připravit oddělené zdroje nových textů i pro hu/uk/ro, ale nezapínat tyto nedokončené verze v přepínači celé aplikace. Dotaz v kterémkoli z osmi jazyků musí fungovat nezávisle na zvoleném jazyce rozhraní.
6. Ověřit reprezentativní dotazy v osmi jazycích, diakritiku a cyrilici, konflikty zemí, neznámé termíny, prázdný výsledek, počty a stránky i Free/Premium ochranu. Výsledek rozdělit na hotové, omezené a pouze připravené části.

## Technický zásah a hranice
Jde o rozšíření serverového vyhodnocování a indexování s jedním společným slovníkem, nikoli výměnu frameworku, samostatnou vyhledávací službu nebo duplikaci katalogu. Před úpravou ověřit aktuální nasazenou funkci, dostupná textová pole a indexy; zachovat kompatibilitu existujících volání. Slovník držet v jednom udržovaném zdroji a z něj odvozovat serverovou reprezentaci, ne spravovat dvě ručně odlišné kopie. Nové tabulky pro kopie nabídek ani překlady nejsou součástí návrhu.

AI zůstane pozastavená. Bez změn cen, limitů, plateb, doporučeného režimu, původních dat nebo celkového vzhledu. Nic nepublikovat.

## Samostatná budoucí funkce
Work Eligibility: občanství, země pobytu, pracovní oprávnění a jeho územní platnost, cílová země zaměstnání a případná podpora zaměstnavatele. Jazyk není občanství ani oprávnění. Nyní bez právních pravidel zemí, nových profilových polí a automatického vylučování.

## Stav
Toto je návrh před zásadnějším rozšířením vyhledávací logiky, ne dokončená Fáze 2B.2. Implementace a praktické testy vícejazyčného hledání čekají na schválení.
