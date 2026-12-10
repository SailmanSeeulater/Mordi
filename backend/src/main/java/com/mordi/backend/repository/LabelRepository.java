package com.mordi.backend.repository;

import com.mordi.backend.model.Label;
import com.mordi.backend.model.User;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public interface LabelRepository extends JpaRepository<Label, Long> {

    /** The person's labels by name, whatever its case, then oldest first: as every picker lists them. */
    @Query("select l from Label l where l.user = :user order by lower(l.name) asc, l.id asc")
    List<Label> findList(@Param("user") User user);

    /** One of the person's own. Someone else's is not found, like one that does not exist. */
    Optional<Label> findByIdAndUser(Long id, User user);

    /**
     * One DELETE, leaving the database to take the label off the entries
     * and to-dos that carried it (ON DELETE SET NULL). Anything already
     * loaded is dropped afterwards, so no row read before it still shows the
     * label. Its own transaction, because the caller has none.
     */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Label l where l.id = :id")
    int deleteLabelById(@Param("id") Long id);

    long countByUser(User user);

    /** Whether the name is taken, ignoring case, as the unique index does. */
    boolean existsByUserAndNameIgnoreCase(User user, String name);

    /** The same, leaving out the label being renamed. */
    boolean existsByUserAndNameIgnoreCaseAndIdNot(User user, String name, Long id);
}
