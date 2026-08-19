// So you can save your extracted products into the H2 database and view them later via your API.
package com.example.unihack.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

@Entity
@Table(name = "products")
@Data
public class ProductEntity {
    
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    
    private String partNumber;
    private String brand;
    private String productName;
    
    @Column(length = 2000)
    private String rawSpecifications; // Stored as JSON string or text
    
    private double confidenceScore;
    private boolean needsReview;
}