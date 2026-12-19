============================================================
  SHINGEKI: KANATLAR - AoT ODM & SHIGANSHINA (GODOT 4.8)
============================================================

KURULUM VE ÇALIŞTIRMA
------------------------------------------------------------
1. Bu .zip arşivini boş bir klasöre çıkartın (veya Godot 4.8'de
   doğrudan Import -> ZIP seçeneği ile içe aktarın).
2. project.godot dosyasını açıp F5 tuşuna basın.
3. Oyun artık Shiganshina temalı ANA MENÜ (scenes/main_menu.tscn)
   ile açılır:
   - TEK OYUNCULU BAŞLAT
   - ÇOK OYUNCULU (ENet UDP Host / IP ile Katıl, Port 7777)
   - HARİTA VE DEV AYARLARI (Titan sayısı 3-24, Seed, Chunk Yarıçapı)

OTOMATİK BOY ÖLÇEKLENDİRME VE PBR DOKULAR (YENİ)
------------------------------------------------------------
- Ana Karakter (Player)           : Tam 1.75 m boy (ayaklar y=0.0)
- Ağır Hantal Dev Titan (15m)     : Tam 15.0 m boy (HEAVY_15M)
- Saf Akılsız Titan (15m)         : Tam 15.0 m boy (PURE_15M)
- Küçük Hızlı Anormal Titan (5–7m): 5.0–7.0 m rastgele (FAST_SMALL)

Yüklenen özel .glb/.fbx/.obj modelleri custom_asset_config.gd
içindeki fit_model_to_height() ile AABB üzerinden otomatik hedef
boyuna ölçeklenir ve her Titan'ın BodyCollision / NapeHitbox kutusu
kendi boyuna göre dinamik ayarlanır.
res://textures/ altındaki PBR albedo, normal ve roughness dokuları
(titan_heavy_albedo.png, titan_pure_albedo.png, titan_fast_albedo.png,
titan_skin_normal.png, titan_skin_roughness.png, scout_jacket_albedo.png)
scripts/titan_materials.gd ile yer tutuculara ve dokusuz .glb
yüzeylerine otomatik uygulanır.

KONTROLLER
------------------------------------------------------------
- W / A / S / D      : Yerde koşu / havada yön düzeltme
- Fare               : Kamera bakışı
- Sol Tık veya Q     : Sol kanca at / tut
- Sağ Tık veya E     : Sağ kanca at / tut (çift kanca = orta nokta çekişi)
- Shift / Havada Space : Gaz Boost (dinamik FOV 75 -> 95)
- Space (yerdeyken)  : Zıplama
- F (veya Orta Tık)  : Levi tarzı SPIN_SLASH (dönerek ense kesme)
- R                  : Sahneyi sıfırla
- Esc veya Tab       : Fare imlecini serbest bırak ("Ana Menüye Dön" açılır)

SİSTEMLER
------------------------------------------------------------
- Ana Menü GUI          : scenes/main_menu.tscn + scripts/main_menu.gd
- ENet Multiplayer      : scripts/network_manager.gd (Autoload)
- Oturum & Dev Dalgası  : scripts/game_session.gd (12 varsayılan, 3 varyant)
- Shiganshina Harita    : scripts/world_streamer.gd (MultiMesh + Chunk Streaming)
- Titan PBR Dokuları    : scripts/titan_materials.gd + textures/*.png
- Gelişmiş Animasyon    : scripts/animation_controller.gd (Pelerin rüzgarı + helisel slash)
- Özel Model Yükleyici  : scripts/custom_asset_config.gd (.glb/.gltf/.obj/.fbx/...)

Ayrıntılı node ağacı ve LOD önerileri için: docs/WORLD_STREAMER_KURULUM.txt
