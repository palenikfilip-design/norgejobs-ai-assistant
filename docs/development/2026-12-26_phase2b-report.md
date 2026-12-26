# Fáze 2B – Manuální katalog, krok 1

## Výsledek
Dashboard má samostatné režimy Doporučené nabídky a Všechny nabídky. Nový režim hledá podle země v celém aktivním katalogu, zahrnuje neobohacené nabídky, stránkuje po 20 a zobrazuje přesný serverový počet. Změny země vracejí stránku na začátek. URL drží režim, zemi a stránku; doporučené filtry a předvolby se nemění. Manuální nabídky nemají procento ani umělé hodnocení shody.

Kontrolní bod: a213ecb, výchozí aplikace 766d32c. Nová cesta používá existující chráněné karty a společný denní zámek/evidenci odemykání. Klient nečte katalog přímo. Limit stránky nejvýše 50 ověřuje server; aplikace používá 20. Neplatné parametry jsou odmítnuty. Řazení: vytvoření sestupně a unikátní ID.

## Skutečně provedené kontroly
- Aktuálně nasazené RPC, dočasný Free účet: Německo 46 125, Norsko 58, Švýcarsko 822. Počty se shodovaly s nezávislým čtením katalogu. Dvě stránky po 20, disjunktní ID a opakování stejného pořadí. Neexistující země má skutečnou nulu; stránka za koncem zůstává prázdná, aniž by změnila celkový počet.
- První vrácená německá nabídka 2d272c52-8fcb-4c5e-9d93-e414c35e3c0c má enriched_at NULL, přesto je zahrnutá.
- Anonymní volání odmítnuto; neplatné limity/offsety odmítnuty; přímé čtení public_jobs nedostupné. Zamčené odpovědi neobsahují firmu, URL, popis, zdrojový portál ani kontakty. Žádná vrácená karta nemá skóre.
- Free: první čtyři odemčení prošla, páté odmítnuto, opakované odemčení nic navíc nestojí. get_job_cards a nový katalog vidí tutéž evidenci.
- Premium na izolovaném testovacím předplatném: normální prohlížení i stránkování, 26 stránek souběžně ve čtyřech vláknech. Počet otevřených detailů skončil přesně na stávajícím limitu 400. Nadlimitní karty zůstaly zamčené bez chráněných polí; další nové odemčení odmítnuto, opakování otevřené nabídky prošlo.
- Prohlížeč Free: země DE/NO/CH, stránkování, žádná procenta, čtyři společně otevřené karty, přepnutí na doporučení a zpět se zachováním stavu. Načítání bez zavádějící nuly, simulovaný výpadek, opakování a skutečně prázdná země. 1280×1800 a 390×844 bez vodorovného přetečení.
- Skutečné tlačítko odemčení v prohlížeči Free otevřelo nabídku, zpřístupnilo původní odkaz a změnilo zbývající počet ze 4 na 3. Stejná nabídka byla otevřená i v doporučeném režimu, návrat do katalogu nestál další odemčení.
- Prohlížeč Premium: dvě stránky otevřených nabídek. Uložené testovací doporučení se skóre 88 a jeho předvolba zůstaly stejné; během prohlížečových kontrol nevznikl požadavek na match-jobs.
- Automatické testy 119/119. Přidáno 6 testů mapování, absence skóre, ochrany zamčeného obsahu, identity, počtu a validace stránky. Živé regrese uchovány v src/test/manualCatalog_live.py.
- Platformní sestavení po změnách bez chyb. AI paused=true, ai_call_log 261 246 před i po kontrolách; Premium limit zůstal 400.

## Bezpečnostní posouzení a omezení ověření
Databázový linter označuje nové authenticated SECURITY DEFINER RPC jako položku k posouzení. Zde je to záměrné: funkce kontroluje auth.uid(), ověřuje parametry a vrací jen existující chráněné karty; nevystavuje tabulku klientovi. Ostatní upozornění linteru (public_companies, veřejné agregované pohledy, pg_net a serverové tabulky bez politik) nejsou předmětem změn a nebyla opravována. Nejde o nový komplexní audit; povinný audit před spuštěním zůstává.

Neprovedeno: aktivní AI párování (záměrně pozastavené), změny plateb nebo doručení přihlášek. Katalog se průběžně mění, proto uvedené počty patří času kontroly. České textové hledání, aliasy zemí, sjednocení předvoleb a pokročilé filtry nejsou součástí tohoto kroku.

## Zachování a úklid
Skutečné předvolby a uložené shody se porovnávají otiskem před a po úklidu testovacích záznamů. Dočasné testovací předplatné, předvolba, shoda a odemčení se odstraní pouze podle testovacích ID/uživatele; skutečné nabídky se nevytvářely ani neměnily. Úvodní stránka, logo, fotografie, globální styly, názvy, ceny a platby nebyly změněny. Nic nebylo publikováno.

Úklid ověřen: testovací předplatné 0 řádků; otisk skutečných shod f60827a74b5d4d6ab1e27bc45ccc3e1a a předvoleb 67f1bbf98e01aa3f1b98e8364dd8616d se před/po shoduje. AI stále pozastavená, 261 246 volání.
