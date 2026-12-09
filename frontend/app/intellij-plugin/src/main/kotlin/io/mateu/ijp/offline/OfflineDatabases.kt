package io.mateu.ijp.offline

import java.io.File
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * Where the offline databases live: ONE per UI and owner, `<root>/<ui>/<owner digest>.db` — root =
 * the IDE's config dir `mateu-offline` ([ideRoot]). The owner is a digest (iss + sub + tenant of the
 * signed-in person), so the file names carry no identity. Each database's 32-byte key is random and
 * kept in the credential store ([KeyStore]: PasswordSafe in the IDE), never next to the file.
 */
class OfflineDatabases(private val root: File, private val keys: KeyStore) {

    interface KeyStore {
        fun get(account: String): String?
        fun set(account: String, secret: String?)
    }

    companion object {
        fun digest(text: String): String =
            MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }.take(32)

        /** A UI's folder name: its hub entry id, else a digest of its base url. */
        fun uiKeyOf(hubEntryId: String?, baseUrl: String): String =
            hubEntryId?.takeIf { Regex("^[A-Za-z0-9_-]{1,64}$").matches(it) } ?: ("b" + digest(baseUrl.trim().trimEnd('/')).take(24))

        /** `<IDE config>/mateu-offline` (the platform's PathManager; read reflectively-free, IDE only). */
        fun ideRoot(): File = File(com.intellij.openapi.application.PathManager.getConfigPath(), "mateu-offline")

        /** PasswordSafe, service names like the rest of Mateu's secrets ([io.mateu.ijp.auth.MateuCredentials]). */
        val PASSWORD_SAFE: KeyStore = object : KeyStore {
            private fun attrs(account: String) = com.intellij.credentialStore.CredentialAttributes(
                com.intellij.credentialStore.generateServiceName("Mateu", account))
            override fun get(account: String): String? =
                com.intellij.ide.passwordSafe.PasswordSafe.instance.getPassword(attrs(account))?.ifBlank { null }
            override fun set(account: String, secret: String?) {
                com.intellij.ide.passwordSafe.PasswordSafe.instance.set(attrs(account),
                    secret?.ifBlank { null }?.let { com.intellij.credentialStore.Credentials("mateu", it) })
            }
        }
    }

    private fun account(uiKey: String, ownerDigest: String) = "offline-key@$uiKey/$ownerDigest"

    fun fileOf(uiKey: String, owner: String): File = File(File(root, uiKey), digest(owner) + ".db")

    /**
     * The owner's database; null when [create] is false and there is none. Throws when the file exists
     * but its key is gone (it is then left as it is — never replaced by an empty one).
     */
    fun open(uiKey: String, owner: String, create: Boolean): OfflineStore? {
        val file = fileOf(uiKey, owner)
        val account = account(uiKey, digest(owner))
        val stored = keys.get(account)
        if (!file.exists()) {
            if (!create) return null
            val key = ByteArray(32).also(SecureRandom()::nextBytes)
            keys.set(account, Base64.getEncoder().encodeToString(key))
            return SqliteOfflineStore.open(file, key)
        }
        val key = stored?.let { runCatching { Base64.getDecoder().decode(it) }.getOrNull() }
            ?: throw SqliteOfflineStore.WrongKeyException(file.name)
        return SqliteOfflineStore.open(file, key)
    }

    /** The UI was removed from the hub: every database of it (every owner) and their keys go. */
    fun deleteUi(uiKey: String) {
        val dir = File(root, uiKey)
        if (!Files.exists(dir.toPath(), LinkOption.NOFOLLOW_LINKS)) return
        dir.listFiles { f -> f.name.endsWith(".db") }?.forEach { keys.set(account(uiKey, it.name.removeSuffix(".db")), null) }
        deleteTree(dir.toPath())
    }

    /** Deletes a tree WITHOUT following links (never File.deleteRecursively — see build.gradle.kts). */
    private fun deleteTree(path: Path) {
        if (Files.isSymbolicLink(path)) { Files.delete(path); return }
        Files.walkFileTree(path, object : SimpleFileVisitor<Path>() {
            override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult { Files.delete(file); return FileVisitResult.CONTINUE }
            override fun visitFileFailed(file: Path, exc: java.io.IOException): FileVisitResult { Files.deleteIfExists(file); return FileVisitResult.CONTINUE }
            override fun postVisitDirectory(dir: Path, exc: java.io.IOException?): FileVisitResult { Files.delete(dir); return FileVisitResult.CONTINUE }
        })
    }
}
