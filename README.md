# 💿 Sillon

**Domptez votre collection, un microsillon à la fois.**

[![Docker Support](https://img.shields.io/badge/Docker-Ready-blue?logo=docker)](https://www.docker.com/)
[![Node.js Version](https://img.shields.io/badge/Node.js-v22-green?logo=node.js)](https://nodejs.org/)

---

## 🎸 C'est quoi Sillon ?

Marre des fichiers Excel poussiéreux ou des étagères où l'on ne retrouve jamais rien ? **Sillon** est votre nouveau compagnon de route pour gérer votre audiothèque. Que vous soyez un collectionneur compulsif de vinyles colorés ou un puriste du pressage original, Sillon vous permet de cataloguer, visualiser et chérir votre musique avec une interface moderne, fluide et un brin rétro.

<img width="1841" height="989" alt="image" src="https://github.com/user-attachments/assets/0670c6cb-78aa-4723-a21a-ab58615eeec3" />
<img width="1841" height="989" alt="image" src="https://github.com/user-attachments/assets/cfebcb15-b015-41c4-8967-776baadbb072" />


---

## 🚀 Fonctionnalités du Groove

* **🗂️ Gestion de Collection :** Ajoutez vos albums, gérez les labels, les formats, les pressages et les listes de pistes.
* **📷 Ajout par code-barres :** Douchette USB, caméra du smartphone ou recherche artiste/titre : pochette, pistes et infos Discogs remplies automatiquement.
* **🔤 Tri intelligent :** *The Beatles* à B, *Les Rita Mitsouko* à R ; tri par artiste, album, année ou ajout récent, index alphabétique.
* **💿 Platine 3D :** Feuilletez vos pochettes en 3D (WebGL), le disque sort de sa pochette et tourne à 33⅓ tr/min.
* **👥 Utilisateurs & rôles :** Administrateur ou Lecture seule, mots de passe hachés, sessions révocables.
* **📊 Stats Dashboard :** Top artistes, styles, décennies, formats, états des disques.
* **📂 Wishlist :** Ce que vous cherchez en brocante, transférable en un clic dans la collection.
* **🌈 Vinyles colorés & macarons :** Couleur du disque et image du macaron affichées partout.
* **🔄 Enrichissement Discogs :** Récupération en masse des pochettes et pistes manquantes.
* **💾 Backup & Restore :** Toute la base et les photos dans un seul ZIP.
* **🔐 Prêt pour Internet :** CSP, CSRF, cookies sécurisés, limitation des connexions — voir [DEPLOIEMENT.md](DEPLOIEMENT.md).

**Raccourcis clavier (bibliothèque) :** `/` rechercher · `G` grille · `L` liste · `P` platine 3D · `←` `→` naviguer · `Entrée` ouvrir · `Échap` fermer.

---

## 🛠️ Installation (Local)

### Prérequis
* **Node.js v22** ou supérieur
* Un navigateur qui aime la musique

### Étapes
1.  Clonez ce dépôt.
2.  Installez les dépendances :
    ```bash
    npm install
    ```
3.  Lancez le serveur :
    ```bash
    node app.js
    ```
4.  Rendez-vous sur `http://localhost:3002`.

---

## 🐳 Installation (Docker - La méthode VIP)

C'est la méthode recommandée pour garder vos données bien au chaud.

1.  Assurez-vous d'avoir **Docker** et **Docker Compose** installés.
2.  Lancez la commande magique :
    ```bash
    docker compose up -d --build
    ```
3.  **C'est tout.** Votre collection est persistante dans les dossiers `./database` et `./public/uploads`.



---

## 🎨 Design & Couleurs
L'application utilise une esthétique **Glassmorphism** avec des touches de violet profond (`#831a86`) et de bleu pastel (`#c1c4ef`) pour une expérience visuelle relaxante, idéale pour écouter un bon disque.

---

## 🎷 Le mot de la fin
> "La musique mérite mieux qu'un tableau de calcul. Elle mérite un écrin."

*Développé avec ❤️ pour les amoureux du son.*
