"""Curated, individually named dishes (editorial). Each line is a real dish commonly sold in India.

Format:  '@ section | cuisine | states | extra categories'  sets defaults for the lines below it.
         'Name | key ingredients | options'   options: aka=a/b  spice=0-3  season=...  cats=a/b  p=protein  desc=...
States are ISO 3166-2:IN codes and mark the dish as a regional specialty of those states (empty = pan-India).
Ingredients are the commonly used key ingredients, not a full recipe: allergen / vegan / Jain flags derived from them
are indicative only.
"""

TEXT = r"""
# ===================== REGIONAL SPECIALTIES (all 28 states + 8 UTs) =====================
@ regional specials | andhra | AP |
Pesarattu | green gram,rice,ginger,green chilli,onion | aka=pesarattu dosa; spice=1
MLA Pesarattu | green gram,upma,rava,ginger,green chilli | spice=1
Gongura Pachadi | gongura leaves,red chilli,garlic,oil | spice=3
Gutti Vankaya Kura | brinjal,peanut,sesame,tamarind,spices | spice=2; aka=stuffed brinjal curry
Pulihora | rice,tamarind,peanut,curry leaves,mustard | aka=tamarind rice; spice=2
Andhra Pappu | toor dal,tomato,tamarind,ghee | aka=andhra dal; spice=1
Punugulu | rice batter,urad dal,onion,green chilli | spice=1
Mirchi Bajji | green chilli,gram flour,tamarind,onion | spice=2
Andhra Chicken Fry | chicken,red chilli,garlic,curry leaves | spice=3; aka=kodi vepudu
Royyala Iguru | prawn,onion,red chilli,garlic | spice=3; aka=prawn iguru
Chepala Pulusu | fish,tamarind,onion,red chilli | spice=3; aka=fish pulusu
Ulavacharu | horse gram,tamarind,spices | spice=2
Bobbatlu | maida,chana dal,jaggery,ghee | spice=0; cats=festival foods; aka=puran poli/obbattu
Pootharekulu | rice starch sheet,sugar,ghee,dry fruits | spice=0; cats=indian sweets; aka=paper sweet
Ariselu | rice flour,jaggery,sesame,ghee | spice=0; cats=indian sweets/festival foods
Andhra Meals | rice,pappu,sambar,rasam,curd,pickle,poriyal | spice=2; cats=thalis/lunch
Avakaya Annam | rice,mango pickle,ghee | spice=3
@ regional specials | telangana | TG |
Sarva Pindi | rice flour,chana dal,peanut,sesame,green chilli | spice=2
Sakinalu | rice flour,sesame,ajwain | spice=0; cats=festival foods
Jonna Rotte | jowar flour | spice=0; cats=indian breads/vegan
Telangana Kodi Kura | chicken,onion,coconut,spices | spice=3
Natu Kodi Pulusu | country chicken,tamarind,spices | spice=3
Talakaya Kura | mutton head,onion,spices | spice=3
Pachi Pulusu | tamarind,onion,green chilli | spice=2
Malidalu | wheat roti,jaggery,ghee | spice=0; cats=indian sweets
@ regional specials | hyderabadi | TG,AP |
Hyderabadi Haleem | mutton,wheat,lentils,ghee,fried onion | spice=2; season=ramadan; cats=festival foods/high-protein
Chicken Haleem | chicken,wheat,lentils,ghee,fried onion | spice=2; season=ramadan; cats=festival foods/high-protein
Qubani Ka Meetha | dried apricot,sugar,cream | spice=0; cats=desserts
Double Ka Meetha | bread,milk,sugar,ghee,dry fruits | spice=0; cats=desserts
Mirchi Ka Salan | green chilli,peanut,sesame,tamarind | spice=3
Bagara Baingan | brinjal,peanut,sesame,tamarind | spice=2
Bagara Rice | rice,whole spices,fried onion | spice=1
Pathar Ka Gosht | mutton,ginger,garlic,spices | spice=2
Irani Chai | tea,milk,sugar,khoya | spice=0; section=beverages; cats=tea
Osmania Biscuit | maida,butter,sugar,milk | spice=0; section=bakery
Khubani Shahi Tukda | bread,milk,apricot,dry fruits | spice=0; section=desserts
Lukhmi | maida,mutton keema,onion | spice=2; section=snacks
Dum Ka Murgh | chicken,curd,cashew,spices | spice=2
Marag | mutton,bone broth,spices | spice=1; section=soups & salads
@ regional specials | arunachali | AR |
Thukpa | noodles,vegetables,broth | spice=1; section=soups & salads
Pika Pila | bamboo shoot,pork fat,chilli | spice=3; p=pork
Apong | rice beer base,millet | spice=0; section=beverages; desc=Traditional rice-based beverage; listed for reference (may contain alcohol)
Lukter | dried meat,king chilli | spice=3; p=beef
Pehak | fermented soybean,chilli | spice=3
Zan | millet flour,vegetables | spice=0
Arunachali Bamboo Shoot Pork | pork,bamboo shoot,chilli | spice=2
@ regional specials | assamese | AS |
Masor Tenga | fish,tomato,lemon,mustard oil | spice=1; aka=masor tenga/fish tenga
Khar | raw papaya,pulses,alkaline water | spice=0
Aloo Pitika | potato,mustard oil,onion,green chilli | spice=1; aka=alu pitika
Duck Curry with Ash Gourd | duck,ash gourd,spices | spice=2; p=duck; aka=hanhor mangxo
Pork with Bamboo Shoot | pork,bamboo shoot,spices | spice=2
Til Pitha | rice flour,sesame,jaggery | spice=0; season=bihu; cats=festival foods
Narikol Laru | coconut,jaggery | spice=0; season=bihu; cats=indian sweets/festival foods/vegan
Assamese Thali | rice,dal,khar,tenga,pitika,fish | spice=1; cats=thalis
Jolpan | flattened rice,curd,jaggery | spice=0; section=breakfast; aka=chira doi
Ghila Pitha | rice flour,jaggery | spice=0; season=bihu; cats=festival foods
@ regional specials | bihari | BR,JH |
Litti Chokha | wheat flour,sattu,brinjal,potato,tomato,mustard oil | spice=2
Sattu Paratha | wheat flour,sattu,onion,green chilli | spice=1; section=indian breads
Champaran Meat | mutton,garlic,mustard oil,spices | spice=3; aka=ahuna mutton/handi meat
Dal Pitha | rice flour,chana dal,spices | spice=1
Malpua | maida,milk,sugar,fennel | spice=0; section=indian sweets; season=holi
Khaja | maida,sugar,ghee | spice=0; section=indian sweets
Thekua | wheat flour,jaggery,ghee,coconut | spice=0; section=indian sweets; season=chhath; cats=festival foods
Chana Ghugni | black chana,onion,spices | spice=2; section=snacks
Sattu Sharbat | sattu,lemon,cumin,mint | spice=0; section=beverages; cats=regional beverages/vegan; season=summer
Kadhi Bari | gram flour,curd,fritters | spice=1
Anarsa | rice flour,jaggery,sesame | spice=0; section=indian sweets; season=diwali
Tilkut | sesame,jaggery | spice=0; section=indian sweets; season=makar sankranti; cats=festival foods/vegan
@ regional specials | chhattisgarhi | CG |
Chila | rice flour,green chilli,onion | spice=1; section=breakfast; aka=chausela
Fara | rice flour,spices | spice=1
Aamat | mixed vegetables,bamboo shoot,besan | spice=1
Dubki Kadhi | urad dal dumplings,curd,besan | spice=1
Bafauri | chana dal,spices | spice=1; section=snacks
Chhattisgarhi Muthia | rice flour,spices | spice=1
Bore Baasi | fermented rice,curd,onion | spice=0
Dehrori | rice,curd,sugar syrup | spice=0; section=indian sweets
@ regional specials | goan | GA |
Goan Fish Curry | fish,coconut,kokum,red chilli | spice=2; aka=xitt kodi
Prawn Balchao | prawn,vinegar,red chilli,garlic | spice=3
Pork Vindaloo | pork,vinegar,red chilli,garlic | spice=3
Chicken Xacuti | chicken,coconut,poppy seeds,spices | spice=2
Chicken Cafreal | chicken,coriander,green chilli,vinegar | spice=2
Sorpotel | pork,vinegar,spices | spice=3
Fish Recheado | fish,recheado masala,vinegar | spice=3; aka=pomfret recheado
Goan Pork Sausage Pulao | pork sausage,rice,onion | spice=2
Bebinca | coconut milk,egg,ghee,sugar | spice=0; section=desserts; season=christmas; cats=festival foods
Dodol | coconut milk,jaggery,rice flour | spice=0; section=indian sweets; season=christmas
Ros Omelette | egg,chicken gravy,pav | spice=2
Goan Prawn Curry Rice | prawn,coconut,rice,kokum | spice=2; cats=combos
Sol Kadhi | kokum,coconut milk,garlic | spice=0; section=beverages; cats=regional beverages/vegan
Patoleo | rice flour,coconut,jaggery,turmeric leaf | spice=0; section=indian sweets; season=august
Poee | wheat flour,bran | spice=0; section=bakery; aka=goan pao
Mushroom Xacuti | mushroom,coconut,poppy seeds,spices | spice=2
Crab Xec Xec | crab,coconut,spices | spice=2
@ regional specials | gujarati | GJ,DH |
Khaman Dhokla | gram flour,curd,mustard,curry leaves | spice=0; aka=dhokla/khaman; section=snacks
Khatta Dhokla | rice,urad dal,curd | spice=0; section=snacks
Thepla | wheat flour,fenugreek,curd,spices | spice=1; section=indian breads; aka=methi thepla
Fafda Jalebi | gram flour,maida,sugar,papaya chutney | spice=0; section=breakfast; season=dussehra
Khandvi | gram flour,curd,mustard,coconut | spice=0; section=snacks
Handvo | rice,lentils,bottle gourd,sesame | spice=1; section=snacks
Undhiyu | surti papdi,yam,brinjal,muthia,potato | spice=1; season=winter; cats=seasonal/festival foods
Sev Tameta Nu Shaak | sev,tomato,onion,gram flour | spice=1; aka=sev tamatar
Gujarati Kadhi | curd,gram flour,jaggery | spice=0
Dal Dhokli | toor dal,wheat flour,jaggery,peanut | spice=1
Gujarati Thali | roti,dal,kadhi,shaak,rice,farsan,sweet | spice=1; cats=thalis
Surti Locho | gram flour,urad dal,sev,butter | spice=1; section=snacks
Khakhra | wheat flour,fenugreek | spice=0; section=snacks
Muthia | wheat flour,fenugreek,bottle gourd,sesame | spice=1; section=snacks
Patra | colocasia leaves,gram flour,tamarind,jaggery | spice=1; section=snacks; aka=alu vadi
Kutchi Dabeli | pav,potato,dabeli masala,pomegranate,peanut | spice=2; section=street food; aka=dabeli
Mohanthal | gram flour,ghee,sugar,cardamom | spice=0; section=indian sweets; season=diwali
Surti Ghari | maida,ghee,khoya,dry fruits | spice=0; section=indian sweets; season=chandani padvo
Basundi | milk,sugar,cardamom,nuts | spice=0; section=indian sweets
Shrikhand | hung curd,sugar,saffron,cardamom | spice=0; section=indian sweets; aka=amrakhand
Bajra Rotla | pearl millet flour | spice=0; section=indian breads; cats=vegan
Ringan No Olo | brinjal,garlic,green chilli,onion | spice=2; aka=baingan bharta gujarati style
Gathiya | gram flour,carom,pepper | spice=0; section=snacks; aka=bhavnagari gathiya
Lilva Kachori | maida,pigeon peas,green chilli | spice=1; section=snacks; season=winter
@ regional specials | parsi | MH,GJ |
Dhansak | mutton,toor dal,vegetables,dhansak masala | spice=2; aka=mutton dhansak
Chicken Dhansak | chicken,toor dal,vegetables,dhansak masala | spice=2
Salli Boti | mutton,apricot,potato straws | spice=1
Patra Ni Machhi | fish,coconut chutney,banana leaf | spice=1
Akuri | egg,onion,tomato,green chilli | spice=1; section=breakfast; aka=parsi scrambled eggs
Sali Par Eedu | egg,potato straws | spice=1; section=breakfast
Chicken Farcha | chicken,egg,breadcrumbs | spice=1; section=snacks
Lagan Nu Custard | milk,egg,sugar,nutmeg | spice=0; section=desserts; season=parsi weddings
Ravo | semolina,milk,sugar,dry fruits | spice=0; section=desserts; season=navroz
Parsi Mutton Pulao Dal | mutton,rice,dal | spice=1; section=biryani
Parsi Bhonu Thali | dhansak,patra ni machhi,salli boti,custard | spice=2; cats=thalis
Raspberry Soda | soda,raspberry syrup | spice=0; section=beverages; cats=regional beverages/vegan
@ regional specials | bohri | GJ,MH,MP |
Dabba Gosht | mutton,macaroni,egg,cream | spice=1
Kaari Chawal | chicken curry,coconut,rice | spice=2; aka=bohri kaari
Bohri Kheema Samosa | maida,mutton mince | spice=2; section=snacks
Lagan Ni Seekh | chicken mince,egg,baked | spice=1
Malida | wheat,ghee,sugar,dry fruits | spice=0; section=indian sweets
Kalamra | mutton,rice,lentils | spice=2
Bohri Thaal Platter | kheema samosa,dabba gosht,kaari chawal,malida | spice=2; cats=thalis/family meals
@ regional specials | kathiyawadi | GJ |
Sev Usal | green peas,sev,spices,pav | spice=2; section=street food
Kathiyawadi Thali | bajra rotla,ringan olo,kadhi,khichdi,chaas | spice=2; cats=thalis
Lasaniya Bataka | potato,garlic,red chilli | spice=3
Bharela Ringan | brinjal,peanut,gram flour,spices | spice=2
Kathiyawadi Khichdi Kadhi | rice,moong dal,curd,gram flour | spice=1
@ regional specials | haryanvi | HR |
Bajra Khichdi | pearl millet,moong dal,ghee | spice=0
Kachri Ki Sabzi | wild melon,spices | spice=2
Singri Ki Sabzi | sangri beans,spices | spice=2
Mixed Dal Haryanvi | lentils,ghee,spices | spice=1
Hara Dhania Cholia | green chickpeas,coriander,spices | spice=1; season=winter
Methi Gajar | fenugreek,carrot,spices | spice=1; season=winter
Bajre Ki Roti | pearl millet flour,ghee | spice=0; section=indian breads
Alsi Ki Pinni | flaxseed,wheat flour,jaggery,ghee | spice=0; section=indian sweets; season=winter
@ regional specials | himachali | HP |
Dham | rice,rajma,madra,khatta,meetha | spice=1; cats=thalis/festival foods
Chana Madra | chickpeas,curd,ghee,spices | spice=1
Siddu | wheat flour,poppy seeds,walnut,ghee | spice=0; section=breakfast
Babru | wheat flour,black gram | spice=1; section=snacks
Chha Gosht | mutton,curd,gram flour | spice=2
Sepu Vadi | moong dal dumplings,spinach,curd | spice=1
Mittha | rice,jaggery,dry fruits | spice=0; section=indian sweets
Kullu Trout Fry | trout fish,lemon,spices | spice=1; p=fish
Aktori | buckwheat,wheat flour | spice=0; section=bakery
Tudkiya Bhath | rice,lentils,potato,curd | spice=1
@ regional specials | jharkhandi | JH |
Dhuska | rice,chana dal,spices | spice=1; section=breakfast
Rugra Curry | rugra mushroom,onion,spices | spice=2; season=monsoon
Jharkhandi Pitha | rice flour,lentil filling | spice=1
Bamboo Shoot Curry | bamboo shoot,mustard oil,spices | spice=2
Chilka Roti | rice flour,chana dal | spice=0; section=indian breads
Handia | fermented rice | spice=0; section=beverages; desc=Traditional fermented rice drink; listed for reference (may contain alcohol)
Arsa Roti | rice flour,jaggery | spice=0; section=indian sweets
Dudhauri | rice,milk,sugar | spice=0; section=indian sweets
@ regional specials | karnataka | KA |
Bisi Bele Bath | rice,toor dal,vegetables,tamarind,ghee | spice=2; section=rice & dal
Ragi Mudde | finger millet flour | spice=0; cats=vegan/healthy meals
Ragi Mudde with Saaru | finger millet,lentil saaru | spice=2; cats=combos
Mysore Pak | gram flour,ghee,sugar | spice=0; section=indian sweets
Akki Rotti | rice flour,onion,dill,coconut | spice=1; section=breakfast
Jolada Rotti | jowar flour | spice=0; section=indian breads; cats=vegan
Kesari Bath | semolina,sugar,ghee,saffron | spice=0; section=breakfast
Khara Bath | semolina,vegetables,ghee | spice=1; section=breakfast
Chow Chow Bath | kesari bath,khara bath | spice=1; section=breakfast; cats=combos
Vangi Bath | rice,brinjal,vangi bath powder | spice=2; section=rice & dal
Puliyogare | rice,tamarind,peanut,jaggery | spice=2; section=rice & dal
Chitranna | rice,lemon,peanut,curry leaves | spice=1; section=rice & dal; aka=lemon rice
Maddur Vada | rice flour,semolina,onion | spice=1; section=snacks
Benne Dosa | rice,urad dal,butter | spice=0; section=south indian; aka=davangere benne dose
Thatte Idli | rice,urad dal | spice=0; section=south indian
Set Dosa | rice,urad dal,poha | spice=0; section=south indian
Holige | maida,chana dal,jaggery,ghee | spice=0; section=indian sweets; aka=obbattu; season=ugadi
Dharwad Pedha | milk,sugar | spice=0; section=indian sweets
Mysore Masala Dosa | rice,urad dal,red chutney,potato | spice=2; section=south indian
Kosambari | moong dal,cucumber,coconut,lemon | spice=0; section=soups & salads; cats=vegan
Donne Biryani | chicken,rice,mint,green chilli | spice=2; section=biryani
Bangalore Military Mutton Pulao | mutton,rice,mint,spices | spice=2; section=biryani; aka=military hotel pulao
Kodubale | rice flour,butter,spices | spice=1; section=snacks
Uppittu | semolina,vegetables,mustard | spice=1; section=breakfast
@ regional specials | udupi | KA |
Udupi Sambar | toor dal,coconut,jaggery,vegetables | spice=1
Goli Baje | maida,curd,curry leaves | spice=1; section=snacks; aka=mangalore bajji
Mangalore Buns | banana,maida,sugar,curd | spice=0; section=breakfast
Neer Dosa | rice,coconut | spice=0; section=south indian; cats=vegan
Udupi Thali | rice,sambar,rasam,palya,kosambari,payasam | spice=1; cats=thalis
Kotte Kadubu | rice,urad dal,jackfruit leaves | spice=0; section=south indian
Menaskai | pineapple,jaggery,coconut | spice=1
Gojjavalakki | poha,tamarind,jaggery | spice=1; section=breakfast
@ regional specials | mangalorean | KA |
Chicken Ghee Roast | chicken,ghee,byadgi chilli,curd | spice=3
Prawn Ghee Roast | prawn,ghee,byadgi chilli | spice=3
Kori Rotti | chicken curry,rice wafers | spice=2
Kane Rava Fry | ladyfish,rava,red chilli | spice=2; p=fish
Anjal Tawa Fry | kingfish,red chilli,rava | spice=2; p=fish; aka=surmai rava fry
Patrode | colocasia leaves,rice,tamarind | spice=1; section=snacks
Kundapur Chicken | chicken,coconut,byadgi chilli | spice=3
Mangalorean Fish Curry | fish,coconut,tamarind,byadgi chilli | spice=2
@ regional specials | kodava | KA |
Pandi Curry | pork,kachampuli vinegar,spices | spice=3
Akki Otti | rice flour | spice=0; section=indian breads
Kadambuttu | rice | spice=0
Koli Curry | chicken,coconut,spices | spice=2
@ regional specials | kerala | KL,LD |
Appam with Stew | rice batter,coconut milk,vegetables | spice=0; section=breakfast; cats=combos
Puttu Kadala | rice flour,coconut,black chana | spice=1; section=breakfast; cats=vegan
Kerala Sadya | rice,sambar,avial,olan,thoran,payasam | spice=1; cats=thalis/festival foods; season=onam
Avial | mixed vegetables,coconut,curd | spice=0
Olan | ash gourd,coconut milk,cowpeas | spice=0; cats=vegan
Thoran | cabbage,coconut,mustard | spice=1; cats=vegan
Erissery | pumpkin,cowpeas,coconut | spice=0; cats=vegan
Kerala Fish Curry | fish,kudampuli,coconut,red chilli | spice=3; aka=meen curry
Karimeen Pollichathu | pearl spot fish,banana leaf,spices | spice=2; p=fish
Kerala Beef Fry | beef,coconut slices,pepper,curry leaves | spice=3; aka=beef ularthiyathu
Kerala Chicken Roast | chicken,onion,pepper,coconut oil | spice=2
Malabar Parotta | maida,oil | spice=0; section=indian breads; aka=kerala porotta
Kappa and Meen Curry | tapioca,fish curry | spice=3; cats=combos
Idiyappam | rice flour,coconut | spice=0; section=breakfast; aka=string hoppers; cats=vegan
Pathiri | rice flour | spice=0; section=indian breads; cats=vegan
Unniyappam | rice flour,banana,jaggery,ghee | spice=0; section=indian sweets
Pazham Pori | banana,maida,sugar | spice=0; section=snacks; aka=ethakka appam
Ada Pradhaman | rice ada,jaggery,coconut milk | spice=0; section=desserts; season=onam
Palada Payasam | rice ada,milk,sugar | spice=0; section=desserts
Kerala Banana Chips | banana,coconut oil | spice=0; section=snacks; cats=vegan
Sulaimani Tea | tea,lemon,sugar,spices | spice=0; section=beverages; cats=tea/vegan
Kerala Egg Roast | egg,onion,tomato,spices | spice=2
Prawn Mappas | prawn,coconut milk,spices | spice=2
Pidi and Kozhi Curry | rice dumplings,chicken curry | spice=2
Kerala Meals | rice,sambar,rasam,thoran,avial,pickle | spice=1; cats=thalis
Pulissery | curd,coconut,cucumber | spice=0
Kozhikodan Halwa | maida,coconut oil,sugar,cashew | spice=0; section=indian sweets; aka=calicut halwa
Mutta Mala | egg yolk,sugar | spice=0; section=desserts
Kallummakkaya Fry | mussels,spices | spice=2; p=mussels
@ regional specials | lakshadweep | LD |
Mas Podichathu | dried tuna,coconut,onion | spice=2; p=fish
Kilanji | rice flour,egg,coconut | spice=0; section=breakfast
Octopus Fry | octopus,spices | spice=2; p=octopus
Lakshadweep Tuna Curry | tuna,coconut,spices | spice=2; p=fish
Mus Kavaab | tuna,onion,spices | spice=2; p=fish; section=snacks
@ regional specials | malwa | MP |
Poha Jalebi | poha,jalebi,sev | spice=1; section=breakfast; aka=indori poha
Bhutte Ka Kees | grated corn,milk,spices | spice=1; season=monsoon; section=street food
Dal Bafla | wheat dumplings,dal,ghee | spice=1
Sabudana Khichdi | sago,peanut,potato | spice=1; section=breakfast; cats=festival foods; season=navratri
Garadu | yam,spices | spice=2; season=winter; section=street food
Mawa Bati | khoya,maida,sugar syrup | spice=0; section=indian sweets
Malpua Rabdi | malpua,rabdi | spice=0; section=indian sweets
Khopra Pattice | potato,coconut,dry fruits | spice=1; section=street food
Indori Shikanji | milk,dry fruits,saffron | spice=0; section=beverages
Bhopali Gosht Korma | mutton,curd,cashew,spices | spice=2
@ regional specials | maharashtrian | MH |
Misal Pav | sprouts,farsan,onion,pav | spice=3; section=street food; aka=misal
Puneri Misal | sprouts,farsan,pav | spice=2; section=street food
Kolhapuri Misal | sprouts,spicy rassa,pav | spice=3; section=street food
Sabudana Vada | sago,potato,peanut | spice=1; section=snacks; season=navratri
Thalipeeth | multigrain flour,onion,spices | spice=1; section=breakfast
Puran Poli | wheat flour,chana dal,jaggery,ghee | spice=0; section=indian sweets; season=holi; cats=festival foods
Ukadiche Modak | rice flour,coconut,jaggery | spice=0; section=indian sweets; season=ganesh chaturthi; cats=festival foods
Zunka Bhakri | gram flour,onion,jowar bhakri | spice=2
Pithla Bhakri | gram flour,jowar bhakri | spice=1
Bharli Vangi | brinjal,peanut,coconut,goda masala | spice=2
Kanda Poha | flattened rice,onion,peanut | spice=1; section=breakfast
Batata Vada | potato,gram flour,garlic | spice=1; section=snacks
Kothimbir Vadi | coriander,gram flour,sesame | spice=1; section=snacks
Alu Vadi | colocasia leaves,gram flour | spice=1; section=snacks
Amti | toor dal,kokum,goda masala,jaggery | spice=1
Varan Bhaat | toor dal,rice,ghee | spice=0; section=rice & dal
Masale Bhaat | rice,goda masala,vegetables | spice=2; section=rice & dal
Tambda Rassa | mutton,red chilli,spices | spice=3
Pandhra Rassa | mutton,coconut,cashew | spice=1
Kombdi Vade | chicken curry,vade | spice=2
Shrikhand Puri | shrikhand,puri | spice=0; section=indian sweets; season=gudi padwa
Basundi Puri | basundi,puri | spice=0; section=indian sweets
Usal Pav | sprouts,spices,pav | spice=2; section=street food
Sheera | semolina,ghee,sugar | spice=0; section=breakfast
Mumbai Bhel | puffed rice,sev,chutney,onion | spice=1; section=street food
Ragda Pattice | white peas,potato patties | spice=2; section=street food
Bombil Fry | bombay duck fish,rava,spices | spice=2; p=fish
Surmai Fry | kingfish,rava,spices | spice=2; p=fish
Pomfret Fry | pomfret,rava,spices | spice=2; p=fish
Kolambi Bhaat | prawn,rice,spices | spice=2; section=biryani
Solkadhi Fish Thali | fish curry,fish fry,rice,solkadhi | spice=2; cats=thalis
Ghavan | rice flour | spice=0; section=breakfast
Chakli | rice flour,urad dal,sesame | spice=1; section=snacks; season=diwali
Karanji | maida,coconut,sugar | spice=0; section=indian sweets; season=diwali
Shev Bhaji | sev,onion,spicy gravy | spice=3
Mastani | mango,ice cream,milk | spice=0; section=beverages; aka=mango mastani
@ regional specials | malvani | MH,GA |
Malvani Fish Curry | fish,coconut,malvani masala,kokum | spice=3
Malvani Chicken | chicken,coconut,malvani masala | spice=3
Kombdi Vade Malvani | chicken,vade,malvani masala | spice=3
Prawns Koliwada | prawn,gram flour,spices | spice=2; section=snacks
Kolambi Masala | prawn,coconut,malvani masala | spice=3
Tisrya Masala | clams,coconut,spices | spice=2; p=clams
Kurlya Masala | crab,coconut,spices | spice=3
@ regional specials | kolhapuri | MH |
Kolhapuri Tambda Pandhra Thali | mutton,tambda rassa,pandhra rassa,bhakri | spice=3; cats=thalis
Kolhapuri Bhel | puffed rice,spicy chutney | spice=3; section=street food
@ regional specials | manipuri | MN |
Eromba | fermented fish,potato,chilli | spice=3
Singju | cabbage,lotus stem,chilli,perilla | spice=2; section=soups & salads
Chak-Hao Kheer | black rice,milk,sugar | spice=0; section=desserts; aka=chakhao kheer
Kangshoi | vegetables,dry fish | spice=1
Ooti | peas,soda | spice=0
Nga Thongba | fish,potato,spices | spice=2
Paaknam | gram flour,fermented fish,herbs | spice=1
Morok Metpa | king chilli,fermented fish | spice=3
@ regional specials | khasi | ML |
Jadoh | rice,pork,ginger | spice=1
Dohneiiong | pork,black sesame | spice=2
Tungrymbai | fermented soybean,sesame | spice=2
Pumaloi | rice flour | spice=0
Doh Khlieh | pork,onion,ginger | spice=1; section=soups & salads
Nakham Bitchi | dried fish,broth | spice=2; p=fish
Pukhlein | rice flour,jaggery | spice=0; section=indian sweets
@ regional specials | mizo | MZ |
Bai | vegetables,bamboo shoot,pork | spice=1
Vawksa Rep | smoked pork,mustard leaves | spice=1
Koat Pitha | rice flour,banana,jaggery | spice=0; section=snacks
Sawhchiar | rice,pork | spice=1
Chhum Han | steamed vegetables | spice=0; cats=vegan
Mizo Chicken with Bamboo Shoot | chicken,bamboo shoot | spice=1
@ regional specials | naga | NL |
Smoked Pork with Bamboo Shoot | smoked pork,bamboo shoot,king chilli | spice=3
Naga Pork with Axone | pork,axone,chilli | spice=3
Galho | rice,vegetables,pork | spice=1
Naga Chicken Curry | chicken,king chilli,ginger | spice=3
Akibiye | colocasia,yam | spice=0
King Chilli Chutney | bhut jolokia,tomato | spice=3
Naga Fish in Bamboo | fish,bamboo,herbs | spice=2
@ regional specials | odia | OD |
Dalma | toor dal,vegetables,panch phoron | spice=1; cats=vegan
Pakhala Bhata | fermented rice,curd,fried fish | spice=0; season=summer
Chhena Poda | chhena,sugar | spice=0; section=indian sweets
Rasabali | chhena,milk,sugar | spice=0; section=indian sweets
Chhena Gaja | chhena,sugar | spice=0; section=indian sweets
Odia Rasagola | chhena,sugar | spice=0; section=indian sweets; aka=rasagola
Dahi Bara Aloo Dum | urad dal vada,curd,potato curry | spice=2; section=street food; aka=cuttack dahibara
Machha Besara | fish,mustard,spices | spice=2
Chingudi Malai Curry | prawn,coconut milk | spice=1
Santula | mixed vegetables,milk | spice=0
Chakuli Pitha | rice,urad dal | spice=0; section=breakfast
Manda Pitha | rice flour,coconut,jaggery | spice=0; section=indian sweets; season=raja
Arisa Pitha | rice flour,jaggery,sesame | spice=0; section=indian sweets
Kakara Pitha | semolina,coconut,jaggery | spice=0; section=indian sweets
Ghugni Mudhi | dried peas,puffed rice | spice=2; section=street food
Gupchup | puri,potato,tamarind water | spice=2; section=street food; aka=pani puri odisha
Puri Khaja | maida,sugar | spice=0; section=indian sweets
Odia Thali | rice,dalma,santula,besara,khatta | spice=1; cats=thalis
Mudhi Mansa | puffed rice,mutton curry | spice=2
@ regional specials | punjabi | PB,CH,HR,DL |
Sarson Da Saag Makki Di Roti | mustard greens,maize flour,butter | spice=1; season=winter; cats=seasonal
Amritsari Kulcha | maida,potato,onion,butter | spice=1; section=indian breads; aka=amritsari kulcha with chole
Amritsari Fish | fish,gram flour,carom,spices | spice=2; section=snacks
Chole Kulche | white chickpeas,kulcha | spice=2; section=street food
Rajma Chawal | kidney beans,rice | spice=1; section=rice & dal
Kadhi Chawal | curd,gram flour,pakora,rice | spice=1; section=rice & dal
Pindi Chole | chickpeas,tea,spices | spice=2
Punjabi Lassi | curd,sugar,malai | spice=0; section=beverages; cats=lassi
Pinni | wheat flour,ghee,jaggery,nuts | spice=0; section=indian sweets; season=winter
Tandoori Chicken | chicken,curd,tandoori masala | spice=2; section=kebabs & grills
Dhaba Dal | urad dal,chana dal,ghee | spice=1
Paneer Bhurji | paneer,onion,tomato | spice=1
Punjabi Thali | dal,chole,paneer,roti,rice,lassi | spice=2; cats=thalis
Kada Prasad | wheat flour,ghee,sugar | spice=0; section=indian sweets
Gajar Ka Halwa | carrot,milk,ghee,sugar | spice=0; section=indian sweets; season=winter
@ regional specials | rajasthani | RJ |
Dal Baati Churma | wheat baati,dal,churma,ghee | spice=1; cats=thalis
Gatte Ki Sabzi | gram flour dumplings,curd | spice=2
Ker Sangri | ker berries,sangri beans,spices | spice=2
Laal Maas | mutton,mathania chilli,curd | spice=3
Pyaaz Kachori | maida,onion,spices | spice=2; section=snacks
Mirchi Vada | green chilli,potato,gram flour | spice=2; section=snacks; aka=jodhpuri mirchi bada
Bajre Ki Raab | pearl millet,buttermilk | spice=0; section=beverages
Ghevar | maida,ghee,sugar syrup,rabdi | spice=0; section=indian sweets; season=teej
Mawa Kachori | maida,khoya,sugar syrup | spice=0; section=indian sweets
Mohan Maas | mutton,milk,dry fruits | spice=1
Papad Ki Sabzi | papad,curd,spices | spice=2
Rajasthani Thali | dal baati,gatte,ker sangri,churma,bajra roti | spice=2; cats=thalis
Kadhi Kachori | kachori,kadhi | spice=2; section=street food
Malai Ghevar | ghevar,rabdi | spice=0; section=indian sweets; season=teej
Bikaneri Bhujia | moth dal,gram flour,spices | spice=1; section=snacks
Safed Maas | mutton,cashew,cream | spice=1
Kalakand | milk,sugar | spice=0; section=indian sweets; aka=alwar ka mawa
@ regional specials | sikkimese | SK |
Phagshapa | pork fat,radish,chilli | spice=2
Gundruk Soup | fermented greens,tomato | spice=1; section=soups & salads
Sel Roti | rice flour,sugar,ghee | spice=0; section=bakery; season=tihar
Chhurpi Soup | chhurpi cheese,greens | spice=1
Sha Phaley | maida,meat,onion | spice=1; section=snacks; p=beef
Sinki | fermented radish | spice=0
Kinema Curry | fermented soybean,tomato | spice=2
Sikkimese Thukpa | noodles,vegetables | spice=1; section=soups & salads
@ regional specials | tamil | TN,PY |
Ven Pongal | rice,moong dal,ghee,pepper,cumin | spice=1; section=breakfast; aka=khara pongal
Sakkarai Pongal | rice,moong dal,jaggery,ghee | spice=0; section=indian sweets; season=pongal; cats=festival foods
Kothu Parotta | parotta,egg,salna,onion | spice=2
Chicken Kothu Parotta | parotta,chicken,egg,salna | spice=2
Veg Kothu Parotta | parotta,vegetables,salna | spice=2
Parotta Salna | parotta,salna | spice=2
Kuzhi Paniyaram | rice batter,onion,chilli | spice=1; section=breakfast
Adai Avial | rice,lentils,avial | spice=1; section=breakfast
Sambar Rice | rice,sambar,ghee | spice=1; section=rice & dal
Curd Rice | rice,curd,mustard,pomegranate | spice=0; section=rice & dal; aka=thayir sadam
Lemon Rice | rice,lemon,peanut,curry leaves | spice=1; section=rice & dal
Tamil Meals | rice,sambar,rasam,kootu,poriyal,curd | spice=1; cats=thalis
Rasam | tamarind,tomato,pepper,toor dal | spice=2; section=soups & salads; cats=vegan
Mor Kuzhambu | curd,coconut,ash gourd | spice=1
Vatha Kuzhambu | tamarind,sun-dried berries | spice=2; cats=vegan
Kara Kuzhambu | tamarind,shallots,garlic | spice=3; cats=vegan
Kootu | lentils,vegetables,coconut | spice=0
Murukku | rice flour,urad dal,sesame | spice=0; section=snacks; season=diwali
Jigarthanda | milk,almond gum,nannari syrup,ice cream | spice=0; section=beverages; cats=regional beverages; aka=madurai jigarthanda
Filter Coffee | coffee,chicory,milk,sugar | spice=0; section=beverages; cats=coffee; aka=kaapi
Tirunelveli Halwa | wheat,ghee,sugar | spice=0; section=indian sweets
Kovilpatti Kadalai Mittai | peanut,jaggery | spice=0; section=indian sweets; cats=vegan
Paruthi Paal | cotton seed milk,jaggery | spice=0; section=beverages
Sundal | chickpeas,coconut,mustard | spice=0; section=snacks; season=navratri; cats=vegan
Idiyappam with Kurma | idiyappam,vegetable kurma | spice=1; section=breakfast
Rava Kesari | semolina,ghee,sugar,saffron | spice=0; section=indian sweets
Elaneer Payasam | tender coconut,milk | spice=0; section=desserts
Nannari Sarbath | sarsaparilla syrup,lemon | spice=0; section=beverages; cats=regional beverages/vegan
Panakam | jaggery,dry ginger,cardamom | spice=0; section=beverages; season=rama navami; cats=vegan
@ regional specials | chettinad | TN |
Chettinad Chicken Curry | chicken,kalpasi,pepper,coconut | spice=3
Chettinad Mutton Chukka | mutton,pepper,shallots | spice=3
Chettinad Pepper Chicken | chicken,pepper,curry leaves | spice=3
Chettinad Fish Fry | fish,chettinad masala | spice=3
Chettinad Kozhi Varuval | chicken,red chilli,curry leaves | spice=3
Kavuni Arisi | black rice,coconut,sugar | spice=0; section=desserts
Chettinad Nandu Masala | crab,pepper,coconut | spice=3
Kalkandu Vadai | urad dal,rock sugar | spice=0; section=snacks
@ regional specials | tripuri | TR |
Mui Borok | fermented fish,bamboo shoot | spice=2
Wahan Mosdeng | pork,green chilli,onion | spice=3
Chakhwi | bamboo shoot,soda,pork | spice=1
Berma Bwtwi | fermented fish,vegetables | spice=2
Kosoi Bwtwi | french beans,fermented fish | spice=1
Gudok | vegetables,dried fish,bamboo | spice=2
@ regional specials | awadhi | UP |
Galouti Kebab | mutton mince,papaya,spices | spice=1; section=kebabs & grills
Lucknowi Biryani | mutton,rice,saffron,kewra | spice=1; section=biryani; aka=awadhi biryani
Nihari | mutton shank,wheat flour,spices | spice=2; aka=nalli nihari
Kakori Kebab | mutton mince,spices | spice=1; section=kebabs & grills
Shami Kebab | mutton mince,chana dal | spice=1; section=kebabs & grills
Sheermal | maida,milk,saffron,ghee | spice=0; section=indian breads
Kulcha Nihari | nihari,kulcha | spice=2
Basket Chaat | potato basket,chickpeas,chutneys,curd | spice=1; section=street food
Malai Makhan | milk foam,saffron,sugar | spice=0; section=desserts; season=winter; aka=nimish/malaiyo/daulat ki chaat
Murgh Musallam | whole chicken,egg,cashew,spices | spice=2
@ regional specials | north-indian | UP,UK,DL |
Bedmi Puri Aloo | urad dal puri,potato curry | spice=2; section=breakfast
Kachori Sabzi | kachori,potato curry | spice=2; section=breakfast
Banarasi Tamatar Chaat | tomato,potato,ghee,spices | spice=2; section=street food
Banarasi Paan | betel leaf,gulkand,fennel | spice=0; section=desserts
Petha | ash gourd,sugar | spice=0; section=indian sweets; aka=agra petha
Mathura Peda | khoya,sugar | spice=0; section=indian sweets
Imarti | urad dal,sugar syrup | spice=0; section=indian sweets
Baati Chokha | baati,brinjal chokha | spice=2
Aloo Tikki Chaat | potato,chickpeas,chutneys,curd | spice=2; section=street food
Dahi Bhalla | urad dal vada,curd,chutneys | spice=1; section=street food
Ram Laddoo | moong dal fritters,radish,chutney | spice=2; section=street food
Chole Bhature | chickpeas,maida | spice=2
Moong Dal Chilla | moong dal,onion,green chilli | spice=1; section=breakfast; cats=high-protein/vegan
@ regional specials | uttarakhandi | UK |
Kafuli | spinach,fenugreek,rice paste | spice=1
Bhatt Ki Churkani | black soybean,spices | spice=1
Aloo Ke Gutke | potato,jakhiya,spices | spice=2
Chainsoo | black gram,spices | spice=1
Bal Mithai | khoya,sugar balls | spice=0; section=indian sweets
Singori | khoya,coconut,maalu leaf | spice=0; section=indian sweets
Jhangora Ki Kheer | barnyard millet,milk,sugar | spice=0; section=desserts
Mandua Ki Roti | finger millet flour | spice=0; section=indian breads; cats=vegan
Kumaoni Raita | cucumber,curd,mustard | spice=1
Phaanu | lentils,spices | spice=1
@ regional specials | bengali | WB,TR |
Kosha Mangsho | mutton,onion,mustard oil,spices | spice=2
Shorshe Ilish | hilsa,mustard,green chilli | spice=2; season=monsoon; p=fish; aka=ilish bhapa
Bhapa Ilish | hilsa,mustard,coconut | spice=2; season=monsoon; p=fish
Chingri Malai Curry | prawn,coconut milk,spices | spice=1
Macher Jhol | fish,potato,tomato | spice=1; aka=fish jhol
Doi Maach | fish,curd,spices | spice=1
Shukto | bitter gourd,mixed vegetables,milk | spice=0
Aloo Posto | potato,poppy seeds | spice=1; cats=vegan
Luchi Alur Dom | luchi,potato curry | spice=1; section=breakfast
Kolkata Biryani | chicken,rice,potato,egg | spice=1; section=biryani
Kolkata Mutton Biryani | mutton,rice,potato,egg | spice=1; section=biryani
Mughlai Paratha | maida,egg,keema | spice=1; section=indian breads
Kolkata Kathi Roll | paratha,kebab,onion | spice=1; section=rolls
Phuchka | puri,potato,tamarind water | spice=2; section=street food; aka=puchka
Jhalmuri | puffed rice,mustard oil,peanut,onion | spice=2; section=street food; cats=vegan
Ghugni | dried peas,spices | spice=2; section=street food
Kolkata Fish Fry | bhetki fish,breadcrumbs,egg | spice=1; section=snacks
Chicken Kabiraji | chicken,egg lace,breadcrumbs | spice=1; section=snacks
Kolkata Mutton Chop | mutton,potato,breadcrumbs | spice=1; section=snacks
Chicken Rezala | chicken,curd,cashew,poppy | spice=1
Mutton Rezala | mutton,curd,cashew,poppy | spice=1
Chicken Chaap | chicken,curd,poppy,spices | spice=1
Banglar Rosogolla | chhena,sugar syrup | spice=0; section=indian sweets; aka=rasgulla
Mishti Doi | curd,jaggery | spice=0; section=desserts
Sandesh | chhena,sugar | spice=0; section=indian sweets
Nolen Gurer Sandesh | chhena,date palm jaggery | spice=0; section=indian sweets; season=winter
Patishapta | rice flour,coconut,jaggery | spice=0; section=indian sweets; season=poush sankranti
Chomchom | chhena,sugar | spice=0; section=indian sweets
Langcha | chhena,khoya,sugar syrup | spice=0; section=indian sweets
Payesh | rice,milk,jaggery | spice=0; section=desserts; aka=payesh
Bengali Fish Thali | rice,dal,fish curry,bhaja,chutney | spice=1; cats=thalis
Basanti Pulao | rice,ghee,sugar,cashew | spice=0; section=rice & dal
Begun Bhaja | brinjal,mustard oil | spice=1; section=snacks; cats=vegan
Chorchori | mixed vegetables,panch phoron | spice=1; cats=vegan
Dimer Dalna | egg,potato,spices | spice=1
Bengali Khichuri | rice,moong dal,vegetables,ghee | spice=1; season=durga puja; cats=festival foods
Mochar Ghonto | banana flower,coconut | spice=1
Echorer Dalna | raw jackfruit,potato | spice=1
Kolkata Chowmein | noodles,vegetables,soy sauce | spice=1; section=chinese
@ regional specials | kashmiri | JK |
Rogan Josh | mutton,kashmiri chilli,fennel,curd | spice=2; aka=mutton rogan josh
Yakhni | mutton,curd,fennel | spice=0
Gushtaba | mutton meatballs,curd | spice=1
Rista | mutton meatballs,red gravy | spice=2
Tabak Maaz | mutton ribs,milk,ghee | spice=1; section=kebabs & grills
Kashmiri Dum Aloo | baby potato,curd,fennel,kashmiri chilli | spice=2
Nadru Yakhni | lotus stem,curd | spice=0
Haak | collard greens,mustard oil | spice=1; cats=vegan
Modur Pulao | rice,ghee,saffron,dry fruits | spice=0; section=rice & dal
Kashmiri Wazwan Platter | rista,gushtaba,rogan josh,tabak maaz,rice | spice=2; cats=thalis/family meals
Kahwa | green tea,saffron,almonds,cardamom | spice=0; section=beverages; cats=tea/regional beverages
Noon Chai | tea,milk,salt,baking soda | spice=0; section=beverages; cats=tea; aka=sheer chai/pink tea
Kashmiri Girda | wheat flour,yeast | spice=0; section=bakery
Phirni | rice,milk,sugar,cardamom | spice=0; section=desserts
Kashmiri Chaman | paneer,turmeric,fennel | spice=1
@ regional specials | ladakhi | LA |
Skyu | wheat pasta,vegetables,broth | spice=0
Chutagi | wheat pasta,vegetables | spice=0
Ladakhi Thukpa | noodles,vegetables,broth | spice=1; section=soups & salads
Butter Tea | tea,butter,salt | spice=0; section=beverages; cats=tea/regional beverages; aka=gur gur chai
Tingmo | wheat flour,yeast | spice=0; section=indian breads
Khambir | whole wheat | spice=0; section=bakery
Paba | barley,peas flour | spice=0
Apricot Jam Khambir | khambir,apricot | spice=0; section=breakfast
@ regional specials | puducherry | PY |
Puducherry Prawn Curry | prawn,coconut,tamarind | spice=2
Creole Fish Curry | fish,coconut,tomato | spice=2
Chicken Moilee | chicken,coconut milk | spice=1
Puducherry Baguette Sandwich | baguette,cheese,vegetables | spice=0; section=sandwiches
Assad Chicken | chicken,coconut milk,potato | spice=1
@ regional specials | andaman | AN |
Andaman Grilled Lobster | lobster,butter,garlic | spice=1; p=lobster
Andaman Fish Curry | fish,coconut,tamarind | spice=2
Coconut Prawn Curry | prawn,coconut milk | spice=1
Andaman Crab Masala | crab,onion,spices | spice=2
Andaman Tandoori Fish | fish,curd,spices | spice=2; section=kebabs & grills
@ regional specials | punjabi | CH |
@ regional specials | gujarati | DH |
Daman Prawns Fry | prawn,spices | spice=2; section=seafood
Daman Fish Curry Rice | fish,coconut,rice | spice=2
Ubadiyu | vegetables,herbs,clay pot | spice=1; season=winter
Diu Pomfret Fry | pomfret,spices | spice=2; p=fish
@ regional specials | north-indian | DL |
Butter Chicken | chicken,butter,tomato,cream | spice=1; aka=murgh makhani/makhani chicken
Stuffed Fruit Kulfi | milk,fruit | spice=0; section=ice creams
Delhi Fruit Chaat | seasonal fruits,chaat masala | spice=1; section=street food; cats=vegan

# ===================== NORTH INDIAN (pan-India) =====================
@ north indian | north-indian | |
Dal Makhani | urad dal,rajma,butter,cream | spice=1
Dal Tadka | toor dal,ghee,cumin,garlic | spice=1; aka=dal fry
Yellow Dal Fry | toor dal,onion,tomato | spice=1
Dal Panchmel | five lentils,ghee | spice=1
Shahi Paneer | paneer,cashew,cream | spice=1
Matar Paneer | paneer,green peas,tomato | spice=1
Palak Paneer | paneer,spinach,cream | spice=1
Malai Kofta | paneer kofta,cashew gravy,cream | spice=1
Veg Kofta | vegetable kofta,tomato gravy | spice=1
Dum Aloo | baby potato,curd,spices | spice=2
Aloo Gobi | potato,cauliflower,spices | spice=1; cats=vegan
Aloo Matar | potato,green peas,tomato | spice=1; cats=vegan
Jeera Aloo | potato,cumin | spice=1; cats=vegan
Bhindi Masala | okra,onion,tomato | spice=1; cats=vegan
Bhindi Do Pyaza | okra,onion | spice=1; cats=vegan
Baingan Bharta | brinjal,onion,tomato | spice=2; cats=vegan
Chana Masala | chickpeas,onion,tomato | spice=2; cats=vegan
Rajma Masala | kidney beans,tomato | spice=1; cats=vegan
Mix Veg | mixed vegetables,onion,tomato | spice=1
Navratan Korma | mixed vegetables,fruits,cashew,cream | spice=0
Methi Matar Malai | fenugreek,peas,cream | spice=0
Kaju Curry | cashew,tomato,cream | spice=1
Kaju Masala | cashew,onion,tomato | spice=2
Mushroom Matar | mushroom,green peas,tomato | spice=1
Sev Tamatar | sev,tomato | spice=2
Veg Jalfrezi | mixed vegetables,capsicum,tomato | spice=2
Aloo Shimla Mirch | potato,capsicum | spice=1; cats=vegan
Lauki Kofta | bottle gourd kofta,tomato gravy | spice=1
Paneer Lababdar | paneer,tomato,cream,onion | spice=1
Paneer Pasanda | stuffed paneer,cashew gravy | spice=1
Paneer Methi Malai | paneer,fenugreek,cream | spice=0
Stuffed Capsicum | capsicum,potato,spices | spice=1
Kadhi Pakora | curd,gram flour,pakora | spice=1
Chicken Changezi | chicken,cream,tomato,spices | spice=2
Chicken Curry | chicken,onion,tomato,spices | spice=2
Mutton Curry | mutton,onion,tomato,spices | spice=2
Egg Curry | egg,onion,tomato,spices | spice=2; aka=anda curry
Keema Matar | mutton mince,green peas | spice=2
Mutton Keema | mutton mince,onion,spices | spice=2
Chicken Keema | chicken mince,onion,spices | spice=2
Bhuna Gosht | mutton,onion,spices | spice=2
Paya Soup | trotters,spices | spice=2; section=soups & salads; p=mutton
Raan Masala | mutton leg,spices | spice=2; cats=family meals
Egg Bhurji | egg,onion,tomato | spice=1; section=breakfast
Boondi Raita | curd,boondi | spice=0; section=soups & salads
Mix Veg Raita | curd,cucumber,onion,tomato | spice=0; section=soups & salads
Green Salad | cucumber,onion,tomato,carrot | spice=0; section=soups & salads; cats=vegan
Masala Papad | papad,onion,tomato | spice=1; section=snacks; cats=vegan

# ===================== SOUTH INDIAN (pan-India) =====================
@ south indian | south-indian | |
Plain Dosa | rice,urad dal | spice=0; cats=vegan
Masala Dosa | rice,urad dal,potato masala | spice=1
Onion Dosa | rice,urad dal,onion | spice=1
Ghee Roast Dosa | rice,urad dal,ghee | spice=0
Butter Masala Dosa | rice,urad dal,butter,potato | spice=1
Paper Dosa | rice,urad dal | spice=0
Paper Masala Dosa | rice,urad dal,potato masala | spice=1
Rava Dosa | semolina,rice flour,onion | spice=1
Rava Masala Dosa | semolina,rice flour,potato masala | spice=1
Onion Rava Dosa | semolina,rice flour,onion | spice=1
Cheese Dosa | rice,urad dal,cheese | spice=0
Cheese Masala Dosa | rice,urad dal,cheese,potato | spice=1
Paneer Dosa | rice,urad dal,paneer | spice=1
Schezwan Dosa | rice,urad dal,schezwan sauce,vegetables | spice=2
Spring Dosa | rice,urad dal,cabbage,noodles | spice=1
Palak Dosa | rice,urad dal,spinach | spice=0
Egg Dosa | rice,urad dal,egg | spice=1
Chicken Keema Dosa | rice,urad dal,chicken mince | spice=2
Mutton Keema Dosa | rice,urad dal,mutton mince | spice=2
Ragi Dosa | finger millet,urad dal | spice=0; cats=healthy meals
Oats Dosa | oats,rice flour | spice=0; cats=healthy meals
Podi Dosa | rice,urad dal,gunpowder podi,ghee | spice=2
Karam Dosa | rice,urad dal,red chilli chutney | spice=3
Adai | rice,mixed lentils | spice=1; cats=high-protein
Kal Dosa | rice,urad dal | spice=0
Jini Dosa | rice,urad dal,cheese,vegetables,schezwan | spice=2
Plain Uttapam | rice,urad dal | spice=0
Onion Uttapam | rice,urad dal,onion | spice=1
Tomato Uttapam | rice,urad dal,tomato | spice=1
Mixed Veg Uttapam | rice,urad dal,vegetables | spice=1
Cheese Uttapam | rice,urad dal,cheese | spice=0
Idli | rice,urad dal | spice=0; cats=vegan; aka=idly
Idli Sambar | idli,sambar | spice=1
Rava Idli | semolina,curd | spice=0
Button Idli | rice,urad dal | spice=0
Ghee Podi Idli | idli,podi,ghee | spice=2
Fried Idli | idli,spices | spice=1
Sambar Idli | idli,sambar | spice=1
Kanchipuram Idli | rice,urad dal,pepper,cumin,ghee | spice=1
Medu Vada | urad dal,pepper,curry leaves | spice=1; cats=vegan
Sambar Vada | medu vada,sambar | spice=1
Rasam Vada | medu vada,rasam | spice=2
Dahi Vada | medu vada,curd | spice=0
Masala Vada | chana dal,onion,fennel | spice=1; aka=paruppu vadai
Idli Vada Combo | idli,medu vada,sambar | spice=1; cats=combos
Mini Tiffin | idli,dosa,vada,kesari,pongal | spice=1; cats=combos
Appam | rice,coconut | spice=0; cats=vegan
Uttapam Pizza Style | rice batter,cheese,vegetables | spice=1
Mysore Bonda | maida,curd | spice=0; section=snacks
Bonda Soup | urad dal bonda,dal soup | spice=1
Upma | semolina,vegetables,mustard | spice=1; section=breakfast
Rava Upma | semolina,onion,curry leaves | spice=1; section=breakfast
Semiya Upma | vermicelli,vegetables | spice=1; section=breakfast
Kesari | semolina,ghee,sugar | spice=0; section=indian sweets
Filter Coffee Dabara | coffee,milk | spice=0; section=beverages; cats=coffee
South Indian Thali | rice,sambar,rasam,poriyal,curd,papad | spice=1; section=thali

# ===================== SNACKS & STREET FOOD =====================
@ street food | street-food | |
Pani Puri | puri,potato,tamarind water,mint water | spice=2; aka=golgappa/puchka/gupchup
Sev Puri | puri,potato,sev,chutneys | spice=1
Dahi Puri | puri,curd,chutneys,sev | spice=1
Bhel Puri | puffed rice,sev,chutneys,onion | spice=1
Papdi Chaat | papdi,potato,curd,chutneys | spice=1
Raj Kachori | kachori,curd,chutneys,sprouts | spice=1
Samosa Chaat | samosa,chole,curd,chutneys | spice=2
Dahi Papdi Chaat | papdi,curd,chutneys | spice=1
Chole Tikki | chickpeas,potato tikki | spice=2
Pav Bhaji | mixed vegetables,butter,pav | spice=2; cats=dinner
Butter Pav Bhaji | mixed vegetables,butter,pav | spice=2
Cheese Pav Bhaji | mixed vegetables,butter,cheese,pav | spice=2
Jain Pav Bhaji | raw banana,vegetables,butter,pav | spice=2; desc=Pav bhaji made without onion, garlic or potato
Masala Pav | pav,butter,pav bhaji masala | spice=2
Vada Pav | potato,gram flour,pav,garlic chutney | spice=2; aka=wada pav
Cheese Vada Pav | potato,gram flour,pav,cheese | spice=2
Dabeli | pav,potato,dabeli masala,peanut | spice=2
Samosa Pav | samosa,pav,chutney | spice=2
Bombay Sandwich | bread,potato,cucumber,tomato,chutney,butter | spice=1; section=sandwiches
Kanda Bhaji | onion,gram flour | spice=1; section=snacks; aka=onion pakora
Aloo Tikki | potato,spices | spice=1
Kathi Kebab Roll Street | paratha,kebab,onion | spice=2; section=rolls
Corn Chaat | sweet corn,lemon,spices | spice=1; cats=vegan
Masala Corn | sweet corn,butter,spices | spice=1
Bhutta | corn cob,lemon,salt,chilli | spice=1; season=monsoon; cats=vegan
Moong Dal Pakoda | moong dal,green chilli | spice=1; section=snacks
Chana Jor Garam | flattened chickpeas,onion,lemon | spice=2; cats=vegan
Kulhad Chaat | potato,chickpeas,chutneys | spice=1
Matar Kulcha | dried peas,kulcha | spice=2
Egg Bhurji Pav | egg,onion,pav | spice=2
Anda Pav | egg,pav,chutney | spice=1
Bun Maska | bun,butter | spice=0; section=breakfast
Bun Maska Chai Combo | bun,butter,tea | spice=0; section=breakfast; cats=combos
Frankie | flatbread,potato,onion,masala | spice=2; section=rolls
@ snacks | street-food | |
Samosa | maida,potato,peas | spice=1
Punjabi Samosa | maida,potato,peas | spice=1
Onion Samosa | maida,onion,poha | spice=1
Keema Samosa | maida,mutton mince | spice=2
Chicken Samosa | maida,chicken mince | spice=2
Cocktail Samosa | maida,potato | spice=1
Kachori | maida,moong dal | spice=1; aka=khasta kachori
Matar Kachori | maida,green peas | spice=1; season=winter
Aloo Pakora | potato,gram flour | spice=1; cats=vegan
Onion Pakora | onion,gram flour | spice=1; cats=vegan
Paneer Pakora | paneer,gram flour | spice=1
Mirchi Pakora | green chilli,gram flour | spice=2
Gobi Pakora | cauliflower,gram flour | spice=1; cats=vegan
Palak Pakora | spinach,gram flour | spice=1; cats=vegan
Bread Pakora | bread,potato,gram flour | spice=1
Mix Pakora | onion,potato,spinach,gram flour | spice=1; cats=vegan
Chicken Pakora | chicken,gram flour | spice=2
Fish Pakora | fish,gram flour | spice=2
Veg Cutlet | mixed vegetables,breadcrumbs | spice=1
Chicken Cutlet | chicken,potato,breadcrumbs | spice=1
Veg Spring Roll | cabbage,carrot,spring roll sheet | spice=1; section=chinese
Chicken Spring Roll | chicken,cabbage,spring roll sheet | spice=1; section=chinese
Hara Bhara Kebab | spinach,peas,potato | spice=1
Dhokla | gram flour,curd | spice=0
Khandvi Rolls | gram flour,curd,mustard | spice=0
Poha Chivda | flattened rice,peanut,curry leaves | spice=1
Namak Para | maida,carom | spice=0
Mathri | maida,carom,ghee | spice=0
Banana Chips | banana,oil | spice=0; cats=vegan
Masala Peanuts | peanut,gram flour | spice=1; cats=vegan
Makhana Roasted | fox nuts,ghee,spices | spice=1; cats=healthy meals
Sweet Potato Chaat | sweet potato,lemon,chaat masala | spice=1; season=winter; cats=vegan
Paneer Tikka Bites | paneer,curd,spices | spice=2
Chicken Lollipop | chicken wings,cornflour,spices | spice=2; section=chinese
Chicken 65 | chicken,curd,red chilli,curry leaves | spice=3
Gobi 65 | cauliflower,cornflour,red chilli | spice=2
Paneer 65 | paneer,cornflour,red chilli | spice=2
Mushroom 65 | mushroom,cornflour,red chilli | spice=2
Fish 65 | fish,cornflour,red chilli | spice=3
Prawn 65 | prawn,cornflour,red chilli | spice=3
Baby Corn 65 | baby corn,cornflour,red chilli | spice=2
Egg 65 | egg,cornflour,red chilli | spice=2

# ===================== BREAKFAST =====================
@ breakfast | north-indian | |
Aloo Paratha | wheat flour,potato,butter | spice=1; section=indian breads
Gobi Paratha | wheat flour,cauliflower,butter | spice=1; section=indian breads; season=winter
Paneer Paratha | wheat flour,paneer,butter | spice=1; section=indian breads
Mooli Paratha | wheat flour,radish | spice=1; section=indian breads; season=winter
Methi Paratha | wheat flour,fenugreek | spice=1; section=indian breads
Onion Paratha | wheat flour,onion | spice=1; section=indian breads
Mix Veg Paratha | wheat flour,mixed vegetables | spice=1; section=indian breads
Egg Paratha | wheat flour,egg | spice=1; section=indian breads
Keema Paratha | wheat flour,mutton mince | spice=2; section=indian breads
Cheese Paratha | wheat flour,cheese | spice=0; section=indian breads
Pudina Paratha | wheat flour,mint | spice=0; section=indian breads
Lachha Paratha | wheat flour,ghee | spice=0; section=indian breads
Plain Paratha | wheat flour,ghee | spice=0; section=indian breads
Puri Bhaji | wheat flour,potato curry | spice=1
Chole Puri | chickpeas,puri | spice=2
Besan Chilla | gram flour,onion,tomato | spice=1; cats=vegan/high-protein
Paneer Chilla | gram flour,paneer | spice=1; cats=high-protein
Masala Omelette | egg,onion,tomato,green chilli | spice=1
Cheese Omelette | egg,cheese | spice=0
Plain Omelette | egg,salt | spice=0
Bread Omelette | egg,bread,onion | spice=1
Boiled Eggs | egg | spice=0; cats=high-protein
Half Fry | egg,butter | spice=0
Egg Sandwich | egg,bread,mayonnaise | spice=0; section=sandwiches
Bread Butter Toast | bread,butter | spice=0
Bread Jam | bread,jam,butter | spice=0
Cornflakes with Milk | cornflakes,milk,sugar | spice=0
Oats Porridge | oats,milk,honey | spice=0; section=healthy food
Masala Oats | oats,vegetables,spices | spice=1; section=healthy food; cats=vegan
Sprouts Salad | moong sprouts,onion,tomato,lemon | spice=1; section=healthy food; cats=vegan/high-protein
Dalia | broken wheat,vegetables | spice=0; section=healthy food; cats=vegan
Poha | flattened rice,onion,peanut,curry leaves | spice=1; aka=kanda poha
Upma | semolina,vegetables,mustard,curry leaves | spice=1
Bread Upma | bread,onion,tomato | spice=1
Vermicelli Upma | vermicelli,vegetables | spice=1
Idli Chutney | idli,coconut chutney | spice=0
Pancakes | maida,milk,egg,maple syrup | spice=0; section=bakery
Waffles | maida,milk,egg,butter | spice=0; section=bakery
French Toast | bread,egg,milk,sugar | spice=0
English Breakfast | egg,sausage,toast,beans,hash brown | spice=0; p=chicken; cats=combos

# ===================== INDIAN BREADS =====================
@ indian breads | north-indian | |
Tandoori Roti | wheat flour | spice=0; cats=vegan
Butter Tandoori Roti | wheat flour,butter | spice=0
Rumali Roti | maida,wheat flour | spice=0; cats=vegan
Missi Roti | gram flour,wheat flour,spices | spice=1; cats=vegan
Tawa Roti | wheat flour | spice=0; cats=vegan; aka=chapati/phulka
Butter Roti | wheat flour,butter | spice=0
Plain Naan | maida,curd | spice=0
Butter Naan | maida,curd,butter | spice=0
Garlic Naan | maida,curd,garlic,butter | spice=0
Butter Garlic Naan | maida,garlic,butter | spice=0
Cheese Naan | maida,cheese,butter | spice=0
Cheese Garlic Naan | maida,cheese,garlic,butter | spice=0
Chilli Garlic Naan | maida,garlic,green chilli,butter | spice=1
Kashmiri Naan | maida,dry fruits,cherry | spice=0
Peshawari Naan | maida,dry fruits,coconut | spice=0
Keema Naan | maida,mutton mince | spice=1
Plain Kulcha | maida,curd | spice=0
Butter Kulcha | maida,butter | spice=0
Aloo Kulcha | maida,potato,butter | spice=1
Paneer Kulcha | maida,paneer,butter | spice=1
Onion Kulcha | maida,onion,butter | spice=1
Bhatura | maida,curd | spice=0
Puri | wheat flour | spice=0; cats=vegan
Kerala Parotta | maida,oil | spice=0
Coin Parotta | maida,oil | spice=0
Makki Di Roti | maize flour | spice=0; season=winter; cats=vegan
Bajra Roti | pearl millet flour | spice=0; cats=vegan
Jowar Bhakri | sorghum flour | spice=0; cats=vegan
Roti Basket | assorted breads | spice=0; cats=family meals

# ===================== RICE & DAL =====================
@ rice & dal | north-indian | |
Steamed Rice | basmati rice | spice=0; cats=vegan
Jeera Rice | basmati rice,cumin,ghee | spice=0
Veg Pulao | rice,mixed vegetables,whole spices | spice=1
Matar Pulao | rice,green peas,whole spices | spice=0
Kashmiri Pulao | rice,dry fruits,saffron,milk | spice=0
Paneer Pulao | rice,paneer,whole spices | spice=1
Chicken Pulao | rice,chicken,whole spices | spice=1
Mutton Yakhni Pulao | rice,mutton,stock,fennel | spice=1
Ghee Rice | rice,ghee,cashew | spice=0
Coconut Rice | rice,coconut,curry leaves | spice=0; cats=vegan
Tomato Rice | rice,tomato,spices | spice=1; cats=vegan
Tamarind Rice | rice,tamarind,peanut | spice=2; cats=vegan
Dal Khichdi | rice,moong dal,ghee | spice=0; cats=healthy meals
Masala Khichdi | rice,moong dal,vegetables,spices | spice=1
Dal Chawal | toor dal,rice | spice=1
Dal Rice Combo | dal tadka,jeera rice | spice=1; cats=combos
Rajma Rice Bowl | kidney beans,rice | spice=1; cats=combos
Chole Rice | chickpeas,rice | spice=2; cats=combos
Egg Fried Rice Indian | rice,egg,onion | spice=1

# ===================== DESSERTS & SWEETS =====================
@ indian sweets | indian-sweets | |
Gulab Jamun | khoya,maida,sugar syrup | spice=0
Kala Jamun | khoya,sugar syrup | spice=0
Rasgulla | chhena,sugar syrup | spice=0
Rasmalai | chhena,milk,saffron,pistachio | spice=0
Jalebi | maida,sugar syrup,saffron | spice=0
Jalebi Rabdi | jalebi,rabdi | spice=0
Rabdi | milk,sugar,cardamom | spice=0
Kaju Katli | cashew,sugar | spice=0; season=diwali; cats=festival foods
Besan Ladoo | gram flour,ghee,sugar | spice=0; season=diwali
Motichoor Ladoo | gram flour boondi,ghee,sugar | spice=0; season=diwali
Boondi Ladoo | gram flour boondi,sugar | spice=0
Coconut Ladoo | coconut,condensed milk | spice=0
Rava Ladoo | semolina,ghee,sugar | spice=0
Dry Fruit Ladoo | dates,nuts | spice=0; cats=vegan
Til Ladoo | sesame,jaggery | spice=0; season=makar sankranti; cats=vegan
Milk Cake | milk,sugar | spice=0
Peda | khoya,sugar,cardamom | spice=0
Kesar Peda | khoya,saffron,sugar | spice=0
Barfi | khoya,sugar | spice=0
Kaju Barfi | cashew,sugar | spice=0
Pista Barfi | pistachio,khoya,sugar | spice=0
Coconut Barfi | coconut,sugar,milk | spice=0
Besan Barfi | gram flour,ghee,sugar | spice=0
Chocolate Barfi | khoya,cocoa,sugar | spice=0
Soan Papdi | gram flour,ghee,sugar | spice=0; season=diwali
Moong Dal Halwa | moong dal,ghee,sugar | spice=0; season=winter
Sooji Halwa | semolina,ghee,sugar | spice=0
Badam Halwa | almond,ghee,sugar | spice=0
Lauki Halwa | bottle gourd,milk,sugar | spice=0
Aate Ka Halwa | wheat flour,ghee,sugar | spice=0
Rice Kheer | rice,milk,sugar | spice=0
Seviyan Kheer | vermicelli,milk,sugar | spice=0; season=eid
Sheer Khurma | vermicelli,milk,dates,nuts | spice=0; season=eid; cats=festival foods
Shahi Tukda | bread,ghee,rabdi | spice=0
Malpua with Rabdi | malpua,rabdi | spice=0
Gujiya | maida,khoya,dry fruits | spice=0; season=holi; cats=festival foods
Chum Chum | chhena,sugar,coconut | spice=0
Rajbhog | chhena,saffron,dry fruits | spice=0
Kheer Kadam | chhena,khoya | spice=0
Balushahi | maida,ghee,sugar syrup | spice=0
Chikki | peanut,jaggery | spice=0; season=winter; cats=vegan
Gond Ladoo | edible gum,wheat flour,ghee | spice=0; season=winter
Anjeer Barfi | figs,nuts | spice=0; cats=vegan
Kaju Roll | cashew,pistachio,sugar | spice=0
Angoori Rabdi | mini rasgulla,rabdi | spice=0
@ desserts | bakery | |
Chocolate Brownie | chocolate,maida,butter,egg | spice=0
Walnut Brownie | chocolate,walnut,butter,egg | spice=0
Brownie with Ice Cream | brownie,vanilla ice cream | spice=0
Choco Lava Cake | chocolate,maida,butter,egg | spice=0
Tiramisu | coffee,mascarpone,ladyfinger | spice=0
Cheesecake | cream cheese,biscuit,butter | spice=0
Blueberry Cheesecake | cream cheese,blueberry,biscuit | spice=0
New York Cheesecake | cream cheese,biscuit | spice=0
Panna Cotta | cream,gelatin,berries | spice=0
Creme Brulee | cream,egg yolk,sugar | spice=0
Chocolate Mousse | chocolate,cream,egg | spice=0
Mango Mousse | mango,cream | spice=0; season=summer
Fruit Custard | milk,custard powder,fruits | spice=0
Caramel Custard | milk,egg,sugar | spice=0
Gulab Jamun Cheesecake | cream cheese,gulab jamun | spice=0
Rasmalai Tres Leches | sponge,milk,saffron | spice=0
Donut | maida,sugar,yeast | spice=0
Chocolate Donut | maida,chocolate,sugar | spice=0
Cupcake | maida,butter,egg,sugar | spice=0
Macarons | almond flour,egg white,sugar | spice=0
Apple Pie | apple,maida,butter | spice=0
Banoffee Pie | banana,toffee,cream,biscuit | spice=0
Churros | maida,sugar,cinnamon,chocolate | spice=0
Mango Sticky Rice | sticky rice,mango,coconut milk | spice=0; season=summer
Kunafa | kataifi,cheese,sugar syrup,pistachio | spice=0; section=middle eastern
Baklava | phyllo,nuts,honey | spice=0; section=middle eastern

# ===================== BEVERAGES (curated; flavour families are generated) =====================
@ beverages | beverages | | regional beverages
Masala Chai | tea,milk,ginger,cardamom | spice=0; cats=tea; aka=chai
Adrak Chai | tea,milk,ginger | spice=0; cats=tea; aka=ginger tea
Elaichi Chai | tea,milk,cardamom | spice=0; cats=tea
Cutting Chai | tea,milk,sugar | spice=0; cats=tea
Tandoori Chai | tea,milk,clay pot | spice=0; cats=tea
Kulhad Chai | tea,milk,spices | spice=0; cats=tea
Lemon Tea | tea,lemon,honey | spice=0; cats=tea/vegan
Green Tea | green tea | spice=0; cats=tea/vegan
Ginger Honey Lemon Tea | ginger,honey,lemon | spice=0; cats=tea
Lemongrass Tea | lemongrass,tea | spice=0; cats=tea/vegan
Black Tea | tea | spice=0; cats=tea/vegan
Iced Tea | tea,lemon,sugar | spice=0; cats=tea/vegan
Peach Iced Tea | tea,peach,sugar | spice=0; cats=tea/vegan
Hot Chocolate | milk,cocoa,sugar | spice=0
Haldi Doodh | milk,turmeric,pepper | spice=0; aka=turmeric latte
Badam Milk | milk,almond,saffron | spice=0
Rose Milk | milk,rose syrup | spice=0
Kesar Badam Doodh | milk,saffron,almond | spice=0
Fresh Lime Soda | lime,soda,sugar,salt | spice=0; cats=mocktails/vegan; aka=lime soda
Fresh Lime Water | lime,water,sugar | spice=0; cats=vegan; aka=nimbu pani/shikanji
Masala Chaas | buttermilk,cumin,mint | spice=0; aka=chaas/mattha/majjiga/neer mor
Jaljeera | cumin,mint,tamarind,black salt | spice=1; cats=vegan
Aam Panna | raw mango,cumin,mint,sugar | spice=0; season=summer; cats=vegan
Kokum Sharbat | kokum,sugar,cumin | spice=0; cats=vegan
Rose Sharbat | rose syrup,water,basil seeds | spice=0; cats=vegan; aka=rooh afza sharbat
Bel Sharbat | wood apple,jaggery | spice=0; season=summer; cats=vegan
Thandai | milk,almond,fennel,saffron,pepper | spice=0; season=holi; cats=festival foods
Sugarcane Juice | sugarcane,ginger,lemon | spice=0; season=summer; cats=fruit juices/vegan
Tender Coconut Water | tender coconut | spice=0; cats=vegan; aka=nariyal pani/elaneer
Virgin Mojito | lime,mint,soda,sugar | spice=0; cats=mocktails/vegan
Blue Lagoon | blue curacao syrup,lemonade,soda | spice=0; cats=mocktails/vegan
Watermelon Mojito | watermelon,mint,soda | spice=0; cats=mocktails/vegan
Virgin Pina Colada | pineapple,coconut cream | spice=0; cats=mocktails/vegan
Mint Lemonade | lemon,mint,sugar | spice=0; cats=mocktails/vegan
Cold Coffee | coffee,milk,sugar,ice cream | spice=0; cats=cold coffee
Cold Coffee with Ice Cream | coffee,milk,ice cream | spice=0; cats=cold coffee
Hazelnut Cold Coffee | coffee,milk,hazelnut syrup | spice=0; cats=cold coffee
Cold Brew | coffee,water | spice=0; cats=coffee/vegan
Iced Americano | espresso,water,ice | spice=0; cats=coffee/vegan
Iced Latte | espresso,milk,ice | spice=0; cats=coffee
Cappuccino | espresso,milk | spice=0; cats=coffee
Cafe Latte | espresso,milk | spice=0; cats=coffee
Americano | espresso,water | spice=0; cats=coffee/vegan
Espresso | coffee | spice=0; cats=coffee/vegan
Cafe Mocha | espresso,milk,chocolate | spice=0; cats=coffee
Caramel Frappe | coffee,milk,caramel,ice | spice=0; cats=cold coffee
Dalgona Coffee | coffee,sugar,milk | spice=0; cats=coffee
Falooda | rose syrup,vermicelli,basil seeds,ice cream,milk | spice=0; section=desserts
Royal Falooda | falooda,dry fruits,ice cream | spice=0; section=desserts
Kulfi Falooda | kulfi,falooda,rose syrup | spice=0; section=desserts

# ===================== FAST FOOD / BURGERS / SANDWICHES / PIZZA / PASTA =====================
@ burgers | fast-food | |
Veg Burger | bun,veg patty,lettuce,mayonnaise | spice=1
Aloo Tikki Burger | bun,potato patty,onion,mayonnaise | spice=1
Paneer Burger | bun,paneer patty,lettuce | spice=1
Crispy Veg Burger | bun,crispy veg patty,mayonnaise | spice=1
Veg Cheese Burger | bun,veg patty,cheese | spice=1
Double Patty Veg Burger | bun,two veg patties,cheese | spice=1
Mushroom Swiss Burger | bun,mushroom,swiss cheese | spice=0
Corn and Cheese Burger | bun,corn patty,cheese | spice=0
Chicken Burger | bun,chicken patty,lettuce,mayonnaise | spice=1
Crispy Chicken Burger | bun,fried chicken,mayonnaise | spice=1
Chicken Cheese Burger | bun,chicken patty,cheese | spice=1
Grilled Chicken Burger | bun,grilled chicken,lettuce | spice=1
Chicken Tikka Burger | bun,chicken tikka,mint mayo | spice=2
Peri Peri Chicken Burger | bun,chicken,peri peri sauce | spice=2
Double Chicken Burger | bun,two chicken patties,cheese | spice=1
Spicy Crispy Chicken Burger | bun,spicy fried chicken,lettuce | spice=2
Fish Burger | bun,fish fillet,tartare sauce | spice=0
Egg Burger | bun,fried egg,onion | spice=1
Mutton Burger | bun,mutton patty,onion | spice=1
Jalapeno Cheese Burger | bun,veg patty,jalapeno,cheese | spice=2
@ sandwiches | fast-food | |
Veg Sandwich | bread,cucumber,tomato,chutney | spice=1
Veg Grilled Sandwich | bread,vegetables,butter | spice=1
Cheese Grilled Sandwich | bread,cheese,butter | spice=0
Corn Cheese Sandwich | bread,corn,cheese | spice=0
Paneer Tikka Sandwich | bread,paneer tikka,cheese | spice=2
Bombay Masala Toast Sandwich | bread,potato masala,vegetables,butter | spice=1
Cheese Chutney Sandwich | bread,cheese,green chutney | spice=1
Chilli Cheese Toast | bread,cheese,green chilli | spice=2
Veg Club Sandwich | bread,vegetables,cheese,mayonnaise | spice=0
Chicken Club Sandwich | bread,chicken,egg,mayonnaise | spice=0
Chicken Tikka Sandwich | bread,chicken tikka,mayonnaise | spice=2
Chicken Mayo Sandwich | bread,chicken,mayonnaise | spice=0
Egg Mayo Sandwich | bread,egg,mayonnaise | spice=0
Tuna Sandwich | bread,tuna,mayonnaise | spice=0
Paneer Bhurji Sandwich | bread,paneer bhurji | spice=1
Aloo Sandwich | bread,potato masala | spice=1
Mushroom Cheese Sandwich | bread,mushroom,cheese | spice=0
Grilled Chicken Panini | ciabatta,chicken,pesto | spice=0
Veg Sub | sub roll,vegetables,sauces | spice=0
Chicken Sub | sub roll,chicken,sauces | spice=0
@ fast food | fast-food | |
French Fries | potato,salt,oil | spice=0; cats=vegan
Peri Peri Fries | potato,peri peri seasoning | spice=2; cats=vegan
Cheese Fries | potato,cheese sauce | spice=0
Loaded Fries | potato,cheese,jalapeno,sauces | spice=1
Masala Fries | potato,chaat masala | spice=1; cats=vegan
Potato Wedges | potato,herbs | spice=0; cats=vegan
Onion Rings | onion,batter | spice=0
Nachos with Salsa | corn chips,salsa | spice=1; section=mexican
Cheesy Nachos | corn chips,cheese sauce,jalapeno | spice=1; section=mexican
Garlic Bread | bread,garlic,butter | spice=0; section=pizza
Cheese Garlic Bread | bread,garlic,butter,cheese | spice=0; section=pizza
Stuffed Garlic Bread | bread,cheese,corn,jalapeno | spice=1; section=pizza
Veg Hot Dog | hot dog bun,veg sausage | spice=0
Chicken Hot Dog | hot dog bun,chicken sausage | spice=0
Chicken Nuggets | chicken,breadcrumbs | spice=0
Chicken Popcorn | chicken,batter | spice=1
Fried Chicken | chicken,flour,spices | spice=1; aka=chicken bucket
Chicken Strips | chicken,breadcrumbs | spice=1
Chicken Wings | chicken wings,sauce | spice=2
BBQ Chicken Wings | chicken wings,bbq sauce | spice=1
Buffalo Wings | chicken wings,hot sauce,butter | spice=2
Peri Peri Chicken Wings | chicken wings,peri peri | spice=2
Veg Nuggets | vegetables,breadcrumbs | spice=0
Cheese Balls | cheese,potato,breadcrumbs | spice=0
Mozzarella Sticks | mozzarella,breadcrumbs | spice=0
Maggi | instant noodles,masala | spice=1; aka=masala maggi
Cheese Maggi | instant noodles,cheese | spice=1
Veg Maggi | instant noodles,vegetables | spice=1
Egg Maggi | instant noodles,egg | spice=1
@ pizza | pizza | |
Margherita Pizza | pizza base,tomato sauce,mozzarella | spice=0
Double Cheese Margherita Pizza | pizza base,tomato sauce,extra mozzarella | spice=0
Farmhouse Pizza | pizza base,onion,capsicum,tomato,mushroom,cheese | spice=0
Veggie Supreme Pizza | pizza base,olives,capsicum,onion,corn,cheese | spice=0
Paneer Tikka Pizza | pizza base,paneer tikka,onion,capsicum,cheese | spice=2
Tandoori Paneer Pizza | pizza base,tandoori paneer,cheese | spice=2
Corn and Cheese Pizza | pizza base,sweet corn,cheese | spice=0
Onion Capsicum Pizza | pizza base,onion,capsicum,cheese | spice=0
Mushroom Pizza | pizza base,mushroom,cheese | spice=0
Four Cheese Pizza | pizza base,four cheeses | spice=0
Pesto Veg Pizza | pizza base,basil pesto,vegetables,cheese | spice=0
Mexican Veg Pizza | pizza base,jalapeno,capsicum,onion,cheese | spice=2
Spicy Paneer Pizza | pizza base,paneer,red paprika,cheese | spice=2
Golden Corn Pizza | pizza base,golden corn,cheese | spice=0
Jain Pizza | pizza base,capsicum,tomato,cheese | spice=0; desc=Pizza made without onion, garlic, mushroom or root vegetables
Veg Exotic Pizza | pizza base,olives,jalapeno,baby corn,cheese | spice=1
Chicken Tikka Pizza | pizza base,chicken tikka,onion,cheese | spice=2
BBQ Chicken Pizza | pizza base,bbq chicken,onion,cheese | spice=1
Chicken Supreme Pizza | pizza base,chicken,olives,capsicum,cheese | spice=1
Chicken Pepperoni Pizza | pizza base,chicken pepperoni,cheese | spice=1
Chicken Keema Pizza | pizza base,chicken mince,onion,cheese | spice=2
Peri Peri Chicken Pizza | pizza base,peri peri chicken,cheese | spice=2
Chicken Sausage Pizza | pizza base,chicken sausage,cheese | spice=1
Tandoori Chicken Pizza | pizza base,tandoori chicken,onion,cheese | spice=2
Butter Chicken Pizza | pizza base,butter chicken,cheese | spice=1
Chicken Golden Corn Pizza | pizza base,chicken,golden corn,cheese | spice=1
Pepperoni Pizza | pizza base,pork pepperoni,cheese | spice=1; p=pork
Meat Lovers Pizza | pizza base,chicken,pepperoni,sausage,cheese | spice=1
Calzone Veg | pizza dough,vegetables,cheese | spice=0
Calzone Chicken | pizza dough,chicken,cheese | spice=1
@ pasta | italian | |
Mac and Cheese | macaroni,cheese sauce | spice=0
Veg Lasagna | pasta sheets,vegetables,cheese,tomato | spice=0
Chicken Lasagna | pasta sheets,chicken,cheese,tomato | spice=0
Baked Pasta Veg | pasta,white sauce,vegetables,cheese | spice=0
Baked Pasta Chicken | pasta,white sauce,chicken,cheese | spice=0
Mushroom Risotto | arborio rice,mushroom,parmesan | spice=0
Chicken Risotto | arborio rice,chicken,parmesan | spice=0
Bruschetta | bread,tomato,basil,olive oil | spice=0; section=snacks; cats=vegan
Minestrone Soup | vegetables,pasta,tomato | spice=0; section=soups & salads
Gnocchi in Tomato Sauce | potato gnocchi,tomato sauce | spice=0
Ravioli Spinach Ricotta | pasta,spinach,ricotta | spice=0

# ===================== CONTINENTAL / AMERICAN / HEALTHY =====================
@ healthy food | continental | |
Grilled Chicken Salad Bowl | grilled chicken,lettuce,vegetables,dressing | spice=0; cats=high-protein/salads
Paneer Protein Bowl | paneer,quinoa,vegetables | spice=1; cats=high-protein
Quinoa Salad | quinoa,vegetables,lemon | spice=0; cats=vegan/salads
Greek Salad | cucumber,tomato,olives,feta | spice=0; cats=salads
Caesar Salad | lettuce,croutons,parmesan,caesar dressing | spice=0; cats=salads
Chicken Caesar Salad | lettuce,chicken,parmesan,caesar dressing | spice=0; cats=salads/high-protein
Fruit Bowl | seasonal fruits | spice=0; cats=vegan
Millet Khichdi Bowl | millets,moong dal,vegetables | spice=1; cats=vegan
Grilled Fish with Veggies | fish,vegetables,lemon butter | spice=0; cats=high-protein
Egg White Omelette | egg white,vegetables | spice=0; cats=high-protein
Tofu Stir Fry Bowl | tofu,vegetables,soy sauce | spice=1; cats=vegan/high-protein
Chickpea Salad | chickpeas,onion,tomato,lemon | spice=0; cats=vegan/high-protein
Brown Rice Chicken Bowl | brown rice,chicken,vegetables | spice=1; cats=high-protein
Rajma Brown Rice Bowl | kidney beans,brown rice | spice=1; cats=vegan
Smoothie Bowl | banana,berries,granola,yogurt | spice=0
Avocado Toast | sourdough,avocado,lemon | spice=0; cats=vegan
Overnight Oats | oats,milk,chia,fruits | spice=0
Keto Chicken Bowl | chicken,vegetables,cheese | spice=0; cats=high-protein
Soya Chunks Pulao | rice,soya chunks,vegetables | spice=1; cats=vegan/high-protein
Sprouts Chaat | moong sprouts,onion,tomato,lemon | spice=1; cats=vegan
@ healthy food | continental | | salads
Sizzler Veg | vegetables,rice,cutlet,sauce | spice=1; section=kebabs & grills
Chicken Sizzler | chicken steak,rice,vegetables,sauce | spice=1; section=kebabs & grills
Paneer Sizzler | paneer steak,rice,vegetables,sauce | spice=1; section=kebabs & grills
Grilled Chicken Steak | chicken,pepper sauce,mash | spice=1; section=kebabs & grills
Fish and Chips | fish,batter,potato,tartare | spice=0; section=seafood
Shepherd's Pie | mutton mince,mashed potato | spice=0; section=regional specials
Roast Chicken with Herbs | chicken,herbs,potato | spice=0; section=kebabs & grills
Mashed Potatoes | potato,butter,cream | spice=0; section=fast food
Cream of Mushroom Soup | mushroom,cream | spice=0; section=soups & salads
Cream of Tomato Soup | tomato,cream | spice=0; section=soups & salads; aka=tomato soup
Chicken Clear Soup | chicken,vegetables,broth | spice=0; section=soups & salads
Veg Clear Soup | vegetables,broth | spice=0; section=soups & salads; cats=vegan
Lemon Coriander Soup | vegetables,lemon,coriander | spice=0; section=soups & salads; cats=vegan
Pumpkin Soup | pumpkin,cream | spice=0; section=soups & salads

# ===================== INTERNATIONAL =====================
@ middle eastern | lebanese | |
Falafel | chickpeas,herbs,sesame | spice=0; cats=vegan
Falafel Wrap | pita,falafel,hummus,salad | spice=0
Hummus with Pita | chickpeas,tahini,olive oil,pita | spice=0; cats=vegan
Chicken Shawarma | chicken,pita,garlic sauce | spice=1; section=rolls
Chicken Shawarma Plate | chicken,pita,garlic sauce,fries | spice=1
Paneer Shawarma | paneer,pita,garlic sauce | spice=1; section=rolls
Rumali Shawarma | chicken,rumali roti,garlic sauce | spice=1; section=rolls
Mezze Platter | hummus,baba ganoush,falafel,pita | spice=0; cats=family meals
Baba Ganoush | brinjal,tahini,olive oil | spice=0; cats=vegan
Fattoush | lettuce,tomato,pita chips,sumac | spice=0; section=soups & salads; cats=vegan
Tabbouleh | bulgur,parsley,tomato,lemon | spice=0; section=soups & salads; cats=vegan
Manakish Zaatar | flatbread,zaatar,olive oil | spice=0; cats=vegan
Chicken Shish Tawook | chicken,yogurt,garlic | spice=1; section=kebabs & grills
@ middle eastern | middle-eastern | |
Chicken Mandi | chicken,rice,mandi spices | spice=1
Mutton Mandi | mutton,rice,mandi spices | spice=1
Al Faham Chicken | chicken,arabic spices | spice=1; section=kebabs & grills
Kuboos | maida,yeast | spice=0; section=indian breads; cats=vegan
Chicken Kabsa | chicken,rice,tomato,spices | spice=1
@ middle eastern | turkish | |
Doner Kebab Wrap | chicken,pita,salad,sauce | spice=1; section=rolls
Adana Kebab | lamb mince,red pepper | spice=2; section=kebabs & grills; p=mutton
Turkish Pide | flatbread,cheese,vegetables | spice=0
Lahmacun | flatbread,minced meat,herbs | spice=1; p=mutton
Turkish Delight | sugar,cornstarch,rose water | spice=0; section=desserts
@ mexican | mexican | |
Veg Tacos | tortilla,beans,salsa,cheese | spice=1
Chicken Tacos | tortilla,chicken,salsa,cheese | spice=1
Paneer Tacos | tortilla,paneer,salsa | spice=1
Veg Burrito | tortilla,rice,beans,salsa | spice=1
Chicken Burrito | tortilla,rice,chicken,beans | spice=1
Veg Burrito Bowl | rice,beans,salsa,corn | spice=1
Chicken Burrito Bowl | rice,chicken,beans,salsa | spice=1
Veg Quesadilla | tortilla,cheese,vegetables | spice=1
Chicken Quesadilla | tortilla,cheese,chicken | spice=1
Veg Enchiladas | tortilla,beans,enchilada sauce,cheese | spice=1
Chicken Enchiladas | tortilla,chicken,enchilada sauce,cheese | spice=1
Mexican Rice | rice,tomato,beans | spice=1; cats=vegan
Guacamole with Chips | avocado,lime,corn chips | spice=0; cats=vegan
Chimichanga | tortilla,beans,cheese | spice=1
@ asian | korean | |
Kimchi Fried Rice | rice,kimchi,egg | spice=2
Veg Bibimbap | rice,vegetables,gochujang | spice=2
Chicken Bibimbap | rice,chicken,vegetables,gochujang | spice=2
Korean Fried Chicken | chicken,gochujang glaze,sesame | spice=2
Tteokbokki | rice cakes,gochujang | spice=3
Korean Ramyeon | noodles,spicy broth,egg | spice=3; aka=ramen
Kimbap | rice,seaweed,vegetables | spice=0
Japchae | glass noodles,vegetables,sesame | spice=1
Chicken Bulgogi | chicken,soy,garlic,pear | spice=1
Korean Corn Dog | sausage,batter,sugar | spice=0; p=chicken
Kimchi | cabbage,chilli,garlic | spice=2; cats=vegan
@ asian | japanese | |
Veg Sushi Roll | sushi rice,nori,cucumber,avocado | spice=0
Salmon Sushi Roll | sushi rice,nori,salmon | spice=0; p=fish
Prawn Tempura Roll | sushi rice,prawn tempura | spice=0
Veg Ramen | noodles,broth,vegetables | spice=1
Chicken Ramen | noodles,broth,chicken,egg | spice=1
Chicken Teriyaki | chicken,teriyaki sauce,rice | spice=0
Chicken Katsu Curry | chicken cutlet,japanese curry,rice | spice=1
Veg Gyoza | dumpling wrapper,vegetables | spice=0; section=momos
Chicken Gyoza | dumpling wrapper,chicken | spice=0; section=momos
Edamame | soybean,salt | spice=0; cats=vegan
Miso Soup | miso,tofu,seaweed | spice=0; section=soups & salads; cats=vegan
Yaki Soba Veg | noodles,vegetables,sauce | spice=1
Yaki Soba Chicken | noodles,chicken,sauce | spice=1
@ asian | thai | |
Thai Green Curry Veg | coconut milk,green curry paste,vegetables,rice | spice=2
Thai Green Curry Chicken | coconut milk,green curry paste,chicken,rice | spice=2
Thai Green Curry Prawn | coconut milk,green curry paste,prawn,rice | spice=2
Thai Red Curry Veg | coconut milk,red curry paste,vegetables,rice | spice=2
Thai Red Curry Chicken | coconut milk,red curry paste,chicken,rice | spice=2
Massaman Curry | coconut milk,peanut,potato,chicken | spice=1
Pad Thai Veg | rice noodles,tofu,peanut,tamarind | spice=1
Pad Thai Chicken | rice noodles,chicken,peanut,egg | spice=1
Pad Thai Prawn | rice noodles,prawn,peanut,egg | spice=1
Tom Yum Soup Veg | lemongrass,galangal,mushroom | spice=2; section=soups & salads; cats=vegan
Tom Yum Soup Chicken | lemongrass,galangal,chicken | spice=2; section=soups & salads
Tom Kha Soup | coconut milk,galangal,mushroom | spice=1; section=soups & salads
Som Tam | raw papaya,peanut,lime,chilli | spice=3; section=soups & salads
Thai Basil Chicken Rice | chicken,holy basil,rice | spice=2
Thai Fried Rice | rice,egg,vegetables,fish sauce | spice=1
@ asian | vietnamese | |
Veg Pho | rice noodles,broth,herbs | spice=0; section=soups & salads
Chicken Pho | rice noodles,chicken,broth | spice=0; section=soups & salads
Banh Mi Chicken | baguette,chicken,pickled vegetables | spice=1; section=sandwiches
Fresh Spring Rolls | rice paper,vegetables,herbs | spice=0; cats=vegan
Vietnamese Coffee | coffee,condensed milk | spice=0; section=beverages; cats=coffee
@ asian | burmese | |
Veg Khow Suey | noodles,coconut curry,toppings | spice=1
Chicken Khow Suey | noodles,coconut curry,chicken | spice=1
Atho | noodles,cabbage,onion,tamarind | spice=2; section=street food; aka=burmese atho
Mohinga | rice noodles,fish broth | spice=1; p=fish
Tea Leaf Salad | fermented tea leaves,peanut,cabbage | spice=1; section=soups & salads
Bejo | fried snacks,onion,tamarind | spice=1; section=street food
@ regional specials | french | |
Croissant | maida,butter | spice=0; section=bakery
Chocolate Croissant | maida,butter,chocolate | spice=0; section=bakery
Chocolate Hazelnut Crepe | crepe,chocolate hazelnut spread | spice=0; section=desserts
Savoury Crepe Mushroom | crepe,mushroom,cheese | spice=0
Quiche Lorraine | pastry,egg,cream,chicken ham | spice=0; p=chicken
Ratatouille | zucchini,brinjal,tomato,capsicum | spice=0; cats=vegan
French Onion Soup | onion,broth,cheese,bread | spice=0; section=soups & salads
@ regional specials | mediterranean | |
Mediterranean Veg Platter | hummus,falafel,pita,salad | spice=0
Grilled Chicken Mediterranean Platter | chicken,hummus,pita,salad | spice=0
Pita Pocket Veg | pita,vegetables,tzatziki | spice=0; section=sandwiches
Shakshuka | egg,tomato,capsicum | spice=1; section=breakfast
@ asian | chinese | |
Dim Sum Veg Basket | dumplings,vegetables | spice=0; section=momos
Dim Sum Chicken Basket | dumplings,chicken | spice=0; section=momos
Kung Pao Chicken | chicken,peanut,dried chilli | spice=2; section=chinese
Kung Pao Paneer | paneer,peanut,dried chilli | spice=2; section=chinese
Chicken Dumpling Soup | chicken dumplings,broth | spice=0; section=soups & salads
Mapo Tofu | tofu,chilli bean paste | spice=3; section=chinese
Peking Style Chicken | chicken,hoisin,cucumber,pancakes | spice=0; section=chinese
Cantonese Chicken Chow Mein | noodles,chicken,soy | spice=1; section=chinese
Bao Chicken | bao bun,chicken,pickles | spice=1; section=momos
Bao Veg | bao bun,vegetables,pickles | spice=1; section=momos
Bao Pork Belly | bao bun,pork belly,pickles | spice=1; section=momos
@ beverages | beverages | |
Bubble Tea Classic | tea,milk,tapioca pearls | spice=0; cats=tea
Taro Bubble Tea | taro,milk,tapioca pearls | spice=0; cats=tea
Matcha Latte | matcha,milk | spice=0; cats=tea
"""
